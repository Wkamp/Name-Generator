import { NameGenerator } from "./dist/NameGenerator.js";
import fs from "node:fs/promises";
import path from "node:path";

function parseCSV(csvText) {
  const lines = csvText.trim().split(/\r?\n/);
  return lines.map((line) => line.split(",").map((v) => v.trim()));
}

async function loadYearData(filePath) {
  const text = await fs.readFile(filePath, "utf-8");
  const rows = parseCSV(text);

  if (rows.length === 0) return { femaleNames: [], maleNames: [] };

  const headerRow = rows[0].map((h) => h.toLowerCase());
  const hasHeader = headerRow.includes("female") || headerRow.includes("male");

  const femaleNames = [];
  const maleNames = [];

  if (hasHeader) {
    const fIdx = headerRow.findIndex((h) => h === "female");
    const mIdx = headerRow.findIndex((h) => h === "male");

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (fIdx >= 0 && row[fIdx]) femaleNames.push(row[fIdx]);
      if (mIdx >= 0 && row[mIdx]) maleNames.push(row[mIdx]);
    }
  } else {
    for (const row of rows) {
      if (row.length >= 2) {
        femaleNames.push(row[0]);
        maleNames.push(row[1]);
      }
    }
  }
  return { femaleNames, maleNames };
}

// saves binary data into models directory
async function saveModel(modelsDir, modelName, binaryData) {
  const binPath = path.join(modelsDir, `${modelName}.bin`);

  await fs.mkdir(modelsDir, { recursive: true });

  await fs.writeFile(binPath, binaryData);

  const fileSizeKB = (binaryData.byteLength / 1024).toFixed(2);
  console.log(`\n✅ Model Saved: ${binPath} (${fileSizeKB} KB)`);
}

async function main() {
  const inputFilePath = process.argv[2];

  if (!inputFilePath) {
    console.error("❌ Error: Please provide a CSV file path.");
    console.log("Usage: node save-model.mjs <path/to/file.csv>");
    process.exit(1);
  }

  try {
    const absolutePath = path.resolve(inputFilePath);
    const modelName = path.parse(inputFilePath).name;

    const modelsDir = path.join(process.cwd(), "models");

    console.log(`📂 Processing: ${absolutePath}`);
    const yearData = await loadYearData(absolutePath);

    console.log(
      `📊 Found ${yearData.femaleNames.length} female and ${yearData.maleNames.length} male names.`,
    );

    const generator = new NameGenerator();

    const binaryData = generator.exportChains(
      yearData.femaleNames,
      yearData.maleNames,
    );

    await saveModel(modelsDir, modelName, binaryData);
  } catch (err) {
    if (err.code === "ENOENT") {
      console.error(`❌ Error: File not found at ${inputFilePath}`);
    } else {
      console.error("❌ Critical error:", err.stack || err.message);
    }
    process.exit(1);
  }
}

main();
