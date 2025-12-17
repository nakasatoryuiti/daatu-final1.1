import { DartThrow, SegmentType, CheckoutPath, GameMode } from '../types';

// Generate all possible single throws on a dart board
const generateValidThrows = (): DartThrow[] => {
  const throws: DartThrow[] = [];

  // Singles 1-20
  for (let i = 1; i <= 20; i++) {
    throws.push({ score: i, multiplier: 1, type: SegmentType.Single, display: `${i}`, value: i });
  }
  // Doubles 1-20
  for (let i = 1; i <= 20; i++) {
    throws.push({ score: i, multiplier: 2, type: SegmentType.Double, display: `D${i}`, value: i * 2 });
  }
  // Trebles 1-20
  for (let i = 1; i <= 20; i++) {
    throws.push({ score: i, multiplier: 3, type: SegmentType.Treble, display: `T${i}`, value: i * 3 });
  }
  // Bull (25) - Standard
  throws.push({ score: 25, multiplier: 1, type: SegmentType.Bull, display: '25', value: 25 });
  // Double Bull (50) - Treated as "BULL" in Fat Bull contexts
  throws.push({ score: 50, multiplier: 2, type: SegmentType.DoubleBull, display: 'BULL', value: 50 });

  return throws;
};

const ALL_THROWS = generateValidThrows();

/**
 * Calculates all possible checkout paths for a given score and game mode.
 */
export const calculateCheckouts = (target: number, mode: GameMode): CheckoutPath[] => {
  // 1. Determine Max Score and Finishers based on Mode
  let maxScore = 180;
  let finishers = ALL_THROWS;

  if (mode === 'double_out') {
    maxScore = 170;
    finishers = ALL_THROWS.filter(t => t.multiplier === 2 || t.type === SegmentType.DoubleBull);
  } else if (mode === 'master_out') {
    maxScore = 180;
    finishers = ALL_THROWS.filter(t => t.type !== SegmentType.Single);
  } else {
    // Single Out
    maxScore = 180;
    finishers = ALL_THROWS; // Any last dart is okay
  }

  // --- SPECIAL LOGIC FOR 181-240 (Setup / Arrange Round) ---
  if (target > 180 && target <= 240) {
    return calculateSetupPaths(target);
  }

  if (target > maxScore || target < 1) return []; // Single out can finish on 1 (S1)

  // Impossible Double Out scores
  if (mode === 'double_out') {
    const impossible = [169, 168, 166, 165, 163, 162, 159];
    if (impossible.includes(target)) return [];
  }

  const paths: CheckoutPath[] = [];

  // --- 1 Dart Checkouts ---
  const oneDart = finishers.find(t => t.value === target);
  if (oneDart) {
    paths.push({ darts: [oneDart], remainder: 0, totalDarts: 1 });
  }

  // --- 2 Dart Checkouts ---
  for (const d1 of ALL_THROWS) {
    const remainder = target - d1.value;
    // For Double/Master Out, remainder must be >= 2 (lowest finisher D1/2). 
    // For Single Out, remainder can be 1 (S1).
    const minRem = mode === 'single_out' ? 1 : 2;
    if (remainder < minRem) continue;

    const validFinishers = finishers.filter(t => t.value === remainder);
    for (const finisher of validFinishers) {
      paths.push({ darts: [d1, finisher], remainder: 0, totalDarts: 2 });
    }
  }

  // --- 3 Dart Checkouts ---
  // Optimization: Max 2-dart finish is 120 (T20+T20) or 100 (DB+DB) or 110 (T20+DB)
  for (const d1 of ALL_THROWS) {
    const r1 = target - d1.value;
    const minRem = mode === 'single_out' ? 1 : 2;
    if (r1 < minRem || r1 > 120) continue;

    for (const d2 of ALL_THROWS) {
      const r2 = r1 - d2.value;
      if (r2 < minRem) continue;

      const validFinishers = finishers.filter(t => t.value === r2);
      for (const finisher of validFinishers) {
        paths.push({ darts: [d1, d2, finisher], remainder: 0, totalDarts: 3 });
      }
    }
  }

  // --- Sorting Logic ---
  return sortPaths(paths, target, mode);
};

// --- Helper for 181-240 Setup Logic ---
const calculateSetupPaths = (target: number): CheckoutPath[] => {
  const paths: CheckoutPath[] = [];

  // Define ideal remainders for the next round
  // 32: D16 (Perfect for Double Out)
  // 50: Bull (Perfect for Master Out / Fat Bull)
  // 40: D20 (Standard)
  // 36: D18 (Standard)
  const preferredRemainders = [32, 50, 40, 36];

  // Also include Max Score strategies (leave whatever remains)
  const maxScoreStrategies = [180, 150]; // T20x3, Bullx3

  // "Fat Bull" preference: Use DoubleBull (50) aggressively.
  // We limit search space to "High Value" throws to avoid performance hit and give "Optimal" advice.
  const highValueThrows = ALL_THROWS.filter(t => 
    (t.score >= 15) || t.type === SegmentType.DoubleBull
  );

  // Helper to find 3 darts summing to exactly 'needed'
  // Strategy: Try to find a path using T20s and Bulls primarily.
  const findSetupFor = (needed: number): CheckoutPath | null => {
    // Heuristic: Try T20 based first
    if (needed > 180) return null; // Impossible in 3 darts
    if (needed < 3) return null; // Unlikely to happen in this range

    // 1. Try uniform T20 or Bull
    if (needed === 180) return { darts: [getThrow('T20'), getThrow('T20'), getThrow('T20')], remainder: target - 180, totalDarts: 3 };
    if (needed === 150) return { darts: [getThrow('BULL'), getThrow('BULL'), getThrow('BULL')], remainder: target - 150, totalDarts: 3 };

    // 2. Search for combinations
    // We only need ONE good path per remainder target
    for (const d1 of highValueThrows) {
      for (const d2 of highValueThrows) {
        const rem = needed - d1.value - d2.value;
        if (rem > 0 && rem <= 60) {
           const d3 = highValueThrows.find(t => t.value === rem) || ALL_THROWS.find(t => t.value === rem);
           if (d3) {
             return { darts: [d1, d2, d3], remainder: target - needed, totalDarts: 3 };
           }
        }
      }
    }
    return null;
  };

  const getThrow = (display: string) => ALL_THROWS.find(t => t.display === display)!;

  // 1. Check Preferred Remainders
  for (const rem of preferredRemainders) {
    const needed = target - rem;
    if (needed <= 180 && needed > 0) {
       const path = findSetupFor(needed);
       if (path) paths.push(path);
    }
  }

  // 2. Check High Score Strategies (if they result in valid remainder <= 170)
  for (const points of maxScoreStrategies) {
    const rem = target - points;
    if (rem > 0 && rem <= 170) {
      // Avoid duplicates if already found in preferred
      if (!paths.some(p => p.remainder === rem)) {
         const path = findSetupFor(points);
         if (path) paths.push(path);
      }
    }
  }
  
  // 3. Fallback: If no preferred remainder found (rare in 181-240 range, but possible), just maximize score.
  if (paths.length === 0) {
     // Default to trying to hit 180 or 150
     const p180 = findSetupFor(180);
     if (p180) paths.push(p180);
     const p150 = findSetupFor(150);
     if (p150) paths.push(p150);
  }

  // Sort: Prefer 32 > 50 > 40/36 > Lower Remainders
  return paths.sort((a, b) => {
    const priority = (r: number) => {
      if (r === 32) return 10;
      if (r === 50) return 9;
      if (r === 40) return 8;
      if (r <= 60) return 5; // Easy finish range
      return 0;
    };
    const pA = priority(a.remainder);
    const pB = priority(b.remainder);
    if (pA !== pB) return pB - pA; // Higher priority first
    return a.remainder - b.remainder; // Smaller remainder better otherwise
  });
};


// --- Standard Sorting Logic (Moved to function) ---
const sortPaths = (paths: CheckoutPath[], target: number, mode: GameMode): CheckoutPath[] => {
  return paths.sort((a, b) => {
    // 1. Total Darts ASC (Fewest is best)
    if (a.totalDarts !== b.totalDarts) {
      return a.totalDarts - b.totalDarts;
    }

    // 2. Special Rule for Master/Single Out in 51-70 range: Prefer Single + Bull (50)
    if ((mode === 'master_out' || mode === 'single_out') && target >= 51 && target <= 70) {
        const isBullFinish = (p: CheckoutPath) => p.darts[p.darts.length - 1].value === 50;
        const startsWithSingle = (p: CheckoutPath) => p.darts[0].type === SegmentType.Single;

        const aBull = isBullFinish(a);
        const bBull = isBullFinish(b);

        if (aBull && !bBull) return -1;
        if (!aBull && bBull) return 1;

        if (aBull && bBull) {
            const aSingle = startsWithSingle(a);
            const bSingle = startsWithSingle(b);
            if (aSingle && !bSingle) return -1;
            if (!aSingle && bSingle) return 1;
        }
    }

    // 3. Prefer D16 Finish
    const isD16 = (p: CheckoutPath) => {
        const last = p.darts[p.darts.length - 1];
        return last.value === 32 && last.type === SegmentType.Double;
    };
    
    const aD16 = isD16(a);
    const bD16 = isD16(b);

    if (aD16 && !bD16) return -1;
    if (!aD16 && bD16) return 1;

    // 4. Uniformity
    const isUniform = (path: CheckoutPath) => {
      const baseScore = path.darts[0].score;
      return path.darts.every(d => d.score === baseScore);
    };
    
    const aUniform = isUniform(a);
    const bUniform = isUniform(b);

    if (aUniform && !bUniform) return -1;
    if (!aUniform && bUniform) return 1;

    // 5. First Dart Value DESC
    for (let i = 0; i < Math.min(a.darts.length, b.darts.length); i++) {
      if (a.darts[i].value !== b.darts[i].value) {
        return b.darts[i].value - a.darts[i].value;
      }
    }
    
    // 6. Multiplier Fallback
    if (a.darts[0].multiplier !== b.darts[0].multiplier) {
      return b.darts[0].multiplier - a.darts[0].multiplier;
    }

    return 0;
  });
};