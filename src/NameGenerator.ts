import { maxNameLength } from "./utils.js";

export const enum Genders {
  FEMALE = "female",
  MALE = "male",
  NEUTRAL = "neutral",
}

const START_SYMBOL = "^";
const END_SYMBOL = "$";

export class NameGenerator {
  // stores global vocabulary, and map to get from char to vocabIdx
  vocabulary!: string;
  vocabularyMap = new Map<string, number>();

  contextToRowOffsetIdxs: Map<string, number> = new Map();
  rowOffsets!: Uint32Array;
  vocabCharIdxs!: Uint8Array; // vocab is limited to 255 uinque chars (end symbol must be included)

  // holds all markov order probabilites as a cdf
  // must be accesed through offset map
  femaleChains!: Uint16Array;
  maleChains!: Uint16Array;
  neutralChains!: Uint16Array;

  maxOrder!: number;

  // imports chains from files
  importChains(binary: Uint8Array) {
    const buffer = binary.buffer;
    const baseOffset = binary.byteOffset;
    const header = new Uint32Array(buffer, baseOffset, 6);

    const [magic, maxOrder, ctxLen, vocabLen, numContexts, totalElements] =
      header;
    if (magic !== 0x43484e53) throw new Error("Invalid file format");

    this.maxOrder = maxOrder;
    let offset = header.byteLength;

    const decoder = new TextDecoder();
    const contexts = JSON.parse(
      decoder.decode(binary.subarray(offset, offset + ctxLen)),
    );
    offset += ctxLen;

    this.contextToRowOffsetIdxs.clear();
    for (let i = 0; i < contexts.length; i++) {
      this.contextToRowOffsetIdxs.set(contexts[i], i);
    }

    this.vocabulary = decoder.decode(
      binary.subarray(offset, offset + vocabLen),
    );
    offset += vocabLen;

    this.vocabularyMap.clear();
    for (let i = 0; i < this.vocabulary.length; i++) {
      this.vocabularyMap.set(this.vocabulary[i], i);
    }

    offset = (offset + 3) & ~3;
    this.rowOffsets = new Uint32Array(
      buffer,
      baseOffset + offset,
      numContexts + 1,
    );
    offset += this.rowOffsets.byteLength;

    this.vocabCharIdxs = new Uint8Array(
      buffer,
      baseOffset + offset,
      totalElements,
    );
    offset += this.vocabCharIdxs.byteLength;

    offset = (offset + 3) & ~3;
    const chainByteLen = totalElements * 2; // Uint16 = 2 bytes

    this.femaleChains = new Uint16Array(
      buffer,
      baseOffset + offset,
      totalElements,
    );
    this.maleChains = new Uint16Array(
      buffer,
      baseOffset + offset + chainByteLen,
      totalElements,
    );
    this.neutralChains = new Uint16Array(
      buffer,
      baseOffset + offset + chainByteLen * 2,
      totalElements,
    );
  }

  // this trains and exports the chains, as a .chain file (binary file)
  exportChains(femaleNames?: string[], maleNames?: string[]): Uint8Array {
    // train the model if not already
    if (femaleNames?.length || maleNames?.length) {
      this.train(femaleNames || [], maleNames || []);
    }
    this.ensureTrained();

    const encoder = new TextEncoder();
    const contextsJson = JSON.stringify(
      Array.from(this.contextToRowOffsetIdxs.keys()),
    );
    const contextsBin = encoder.encode(contextsJson);
    const vocabBin = encoder.encode(this.vocabulary);

    const numContexts = this.contextToRowOffsetIdxs.size;
    const totalElements = this.vocabCharIdxs.length;

    // header: [Magic, MaxOrder, ContextsLen, VocabLen, NumContexts, TotalElements]
    const header = new Uint32Array([
      0x43484e53,
      this.maxOrder,
      contextsBin.length,
      vocabBin.length,
      numContexts,
      totalElements,
    ]);

    // calculate total size with 4-byte alignment for arrays
    let size = header.byteLength + contextsBin.length + vocabBin.length;
    size = (size + 3) & ~3; // align
    size += this.rowOffsets.byteLength;
    size += this.vocabCharIdxs.byteLength;
    size = (size + 3) & ~3; // align for Uint16
    size += this.femaleChains.byteLength * 3; // female + male + neutral

    const buffer = new Uint8Array(size);
    let offset = 0;

    // write header
    buffer.set(new Uint8Array(header.buffer), offset);
    offset += header.byteLength;

    // write strings
    buffer.set(contextsBin, offset);
    offset += contextsBin.length;
    buffer.set(vocabBin, offset);
    offset += vocabBin.length;

    // write row offsets
    offset = (offset + 3) & ~3;
    buffer.set(new Uint8Array(this.rowOffsets.buffer), offset);
    offset += this.rowOffsets.byteLength;

    // write vocab indices
    buffer.set(this.vocabCharIdxs, offset);
    offset += this.vocabCharIdxs.byteLength;

    // write all chains
    offset = (offset + 3) & ~3;
    const chains = [this.femaleChains, this.maleChains, this.neutralChains];
    for (const c of chains) {
      buffer.set(new Uint8Array(c.buffer, c.byteOffset, c.byteLength), offset);
      offset += c.byteLength;
    }

    return buffer;
  }

  generate(gender: Genders, order: number = 4): string {
    this.ensureTrained();

    const generationOrder = order < this.maxOrder ? order : this.maxOrder;

    let sampleChains: Uint16Array;
    if (gender === Genders.FEMALE) {
      sampleChains = this.femaleChains;
    } else if (gender === Genders.MALE) {
      sampleChains = this.maleChains;
    } else {
      sampleChains = this.neutralChains;
    }

    // shouldn't need 50 attempts, mainly here to prevent infinite looping
    for (let attempt = 0; attempt < 50; attempt++) {
      let name = "";
      let context = START_SYMBOL.repeat(generationOrder);

      while (name.length < 15) {
        const contextIdx = this.contextToRowOffsetIdxs.get(context);

        // all contexts should exist
        if (contextIdx === undefined) break;

        const start = this.rowOffsets[contextIdx];
        const end = this.rowOffsets[contextIdx + 1];

        // if row is empty for context, reset name
        if (start === end) break;

        // sample from CDF corresponding to context
        const probSlice = sampleChains.subarray(start, end);
        const localIdx = this.sampleChar(probSlice);

        const vocabIdx = this.vocabCharIdxs[start + localIdx];
        const nextChar = this.vocabulary[vocabIdx];

        if (nextChar === END_SYMBOL) {
          if (name.length > 2) {
            return name.charAt(0).toUpperCase() + name.slice(1);
          }
          break;
        }

        name += nextChar;
        context = (context + nextChar).slice(-generationOrder);
      }
    }
    return "FAIL";
  }

  // uses binary search to find the first value > r
  sampleChar(probSlice: Uint16Array): number {
    // scales as math.random is float in [0, 1]
    const r = Math.floor(Math.random() * 65536);

    let low = 0;
    let high = probSlice.length - 1;

    while (low < high) {
      const mid = (low + high) >>> 1;
      if (probSlice[mid] < r) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    return low;
  }

  train(femaleNames: Array<string>, maleNames: Array<string>) {
    if (femaleNames.length === 0 && maleNames.length === 0) {
      throw new Error(
        "Training failed: At least one name list must be non-empty.",
      );
    }
    const names = femaleNames.concat(maleNames);

    this.computeVocabulary(names);
    this.maxOrder = maxNameLength(names); // max markov order
    this.initContextToRowOffsetMap(names, this.maxOrder);

    // computes raw frequency chains
    const { fRawFreqs, mRawFreqs } = this.computeChains(femaleNames, maleNames);

    // sum male and female frequencies, to create neutral chains
    const nRawFreqs = new Uint32Array(fRawFreqs.length);
    for (let i = 0; i < fRawFreqs.length; i++) {
      // Direct sum of observations
      nRawFreqs[i] = fRawFreqs[i] + mRawFreqs[i];
    }

    this.initMemberChainsAsCDF(fRawFreqs, mRawFreqs, nRawFreqs);
  }

  // converts raw chains, into CDF, and stores in member chains
  initMemberChainsAsCDF(
    rawFemaleChains: Uint32Array,
    rawMaleChains: Uint32Array,
    rawNeutralChains: Uint32Array,
  ): void {
    const totalElements = rawFemaleChains.length;
    const numRows = this.rowOffsets.length - 1;

    // init member chains
    this.femaleChains = new Uint16Array(totalElements);
    this.maleChains = new Uint16Array(totalElements);
    this.neutralChains = new Uint16Array(totalElements);

    for (let i = 0; i < numRows; i++) {
      const start = this.rowOffsets[i];
      const end = this.rowOffsets[i + 1];

      if (start === end) continue;

      // calculate row totals
      let fSum = 0;
      let mSum = 0;
      let nSum = 0;
      for (let j = start; j < end; j++) {
        fSum += rawFemaleChains[j];
        mSum += rawMaleChains[j];
        nSum += rawNeutralChains[j];
      }

      // precalculate weights, to avoid divide by zero checks in loop
      const fWeight = fSum > 0 ? 65535 / fSum : 0;
      const mWeight = mSum > 0 ? 65535 / mSum : 0;
      const nWeight = nSum > 0 ? 65535 / nSum : 0;

      // calculate cumulative totals
      let fAcc = 0;
      let mAcc = 0;
      let nAcc = 0;
      for (let j = start; j < end; j++) {
        fAcc += rawFemaleChains[j];
        mAcc += rawMaleChains[j];
        nAcc += rawNeutralChains[j];

        this.femaleChains[j] = Math.round(fAcc * fWeight);
        this.maleChains[j] = Math.round(mAcc * mWeight);
        this.neutralChains[j] = Math.round(nAcc * nWeight);
      }

      // last element must be highest uint16 value (2^16 - 1)
      this.femaleChains[end - 1] = 65535;
      this.maleChains[end - 1] = 65535;
      this.neutralChains[end - 1] = 65535;
    }
  }

  // Generates frequency chains in matrices without fixed width.
  // But both male and female share exact same structure, to make
  // generating neutral chains simple, as it's average of male & female PDFS
  computeChains(femaleNames: string[], maleNames: string[]) {
    const numContexts = this.contextToRowOffsetIdxs.size;

    // impossible to know fixed sizes until training is finished,
    // as using a CSR matrix format,
    const rowNextChars: number[][] = Array.from(
      { length: numContexts },
      () => [],
    );
    const rowFemaleFreqs: number[][] = Array.from(
      { length: numContexts },
      () => [],
    );
    const rowMaleFreqs: number[][] = Array.from(
      { length: numContexts },
      () => [],
    );

    // does the actual training, if transition exists in one gender and not the other,
    // it's filled with 0
    const trainGender = (names: string[], isFemale: boolean) => {
      for (const name of names) {
        const lowerName = name.toLowerCase();
        for (let order = 1; order <= this.maxOrder; ++order) {
          const paddedName =
            START_SYMBOL.repeat(order) + lowerName + END_SYMBOL;

          for (let i = 0; i < paddedName.length - order; ++i) {
            const ctx = paddedName.slice(i, i + order);
            const ctxIdx = this.contextToRowOffsetIdxs.get(ctx)!;
            const charIdx = this.vocabularyMap.get(paddedName[i + order])!;

            const charsInRow = rowNextChars[ctxIdx];
            const charPos = charsInRow.indexOf(charIdx);

            // new transition
            if (charPos === -1) {
              charsInRow.push(charIdx);
              //
              // only add to the gender currently being trained on

              rowFemaleFreqs[ctxIdx].push(isFemale ? 1 : 0);
              rowMaleFreqs[ctxIdx].push(isFemale ? 0 : 1);
            } else {
              if (isFemale) {
                rowFemaleFreqs[ctxIdx][charPos]++;
              } else {
                rowMaleFreqs[ctxIdx][charPos]++;
              }
            }
          }
        }
      }
    };

    // train dynamic chains on both genders
    trainGender(femaleNames, true);
    trainGender(maleNames, false);

    // calculate fixed array allocations
    let totalElements = 0;
    for (const row of rowNextChars) totalElements += row.length;

    this.rowOffsets = new Uint32Array(numContexts + 1);
    this.vocabCharIdxs = new Uint8Array(totalElements);

    // doubt more than uint16 is needed for raw counts, but uint32 in-case
    const fRawFreqs = new Uint32Array(totalElements);
    const mRawFreqs = new Uint32Array(totalElements);

    // fill in fixed arrays with trained data
    let current = 0;
    for (let i = 0; i < numContexts; i++) {
      this.rowOffsets[i] = current;

      // sorting allows binary search in generation phase, of CDF chains
      const indices = Array.from(rowNextChars[i].keys()).sort(
        (a, b) => rowNextChars[i][a] - rowNextChars[i][b],
      );

      for (const idx of indices) {
        this.vocabCharIdxs[current] = rowNextChars[i][idx];

        // copy frequency counts
        fRawFreqs[current] = rowFemaleFreqs[i][idx];
        mRawFreqs[current] = rowMaleFreqs[i][idx];

        current++;
      }
    }
    this.rowOffsets[numContexts] = current;

    return {
      fRawFreqs,
      mRawFreqs,
    };
  }

  // returns number of unique contexts, to init chain data array
  initContextToRowOffsetMap(names: Array<string>, maxOrder: number) {
    const uniqueContexts: Set<string> = new Set();
    let uniqueContextsIdx = 0;

    for (const name of names) {
      const lowerName = name.toLowerCase();

      // max order is max context size
      // when order == maxOrder, the last symbol will be end symbol (of paddedName)
      for (let order = 1; order <= maxOrder; ++order) {
        const paddedName = START_SYMBOL.repeat(order) + lowerName + END_SYMBOL;

        for (let i = 0; i < paddedName.length - order; ++i) {
          const context = paddedName.slice(i, i + order);
          if (!uniqueContexts.has(context)) {
            this.contextToRowOffsetIdxs.set(context, uniqueContextsIdx++);
            uniqueContexts.add(context);
          }
        }
      }
    }
  }

  computeVocabulary(names: Array<string>) {
    const uniqueChars: Set<string> = new Set(END_SYMBOL);

    for (const name of names) {
      for (const char of name.toLowerCase()) {
        uniqueChars.add(char);
      }
    }

    const vocabStr = [...uniqueChars].join("");

    for (let i = 0; i < vocabStr.length; ++i) {
      this.vocabularyMap.set(vocabStr[i], i);
    }
    this.vocabulary = vocabStr;
  }

  // check in export and generate, to make sure model has data
  ensureTrained() {
    if (!this.vocabulary || !this.rowOffsets || this.rowOffsets.length === 0) {
      throw new Error(
        "NameGenerator: Operation failed. Model must be trained or chains imported first.",
      );
    }
  }
}
