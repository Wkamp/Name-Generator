/// <reference lib="webworker" />

import { NameGenerator } from "./NameGenerator.js";
import { loadChainsBinary } from "./utils.js";

const MODELS_DIR = "/models/";
const YEAR_PREFIX = "yob";

// loads csv from user, and trains generator
async function loadCSVAndSendGenerator(file: File): Promise<void> {
  try {
    // validate file type
    const fileName = file.name.toLowerCase();
    const fileType = file.type.toLowerCase();

    // check extenstion and mime types
    const isValidExtension = fileName.endsWith(".csv");
    const isValidMime = [
      "text/csv",
      "application/csv",
      "application/vnd.ms-excel",
      "text/plain", // some default to plaintext for simple .csv
    ].includes(fileType);

    if (!isValidExtension && !isValidMime) {
      throw new Error("Invalid file type. Please upload a .csv file.");
    }

    // read file
    const text: string = await file.text();

    // parse rows
    const rows: string[][] = text
      .trim()
      .split(/\r?\n/)
      .filter((line) => line.trim() !== "")
      .map((line) => line.split(",").map((v) => v.trim()));

    if (rows.length === 0) {
      throw new Error("File is empty or contains no data.");
    }

    let femaleNames: string[] = [];
    let maleNames: string[] = [];
    let startIndex = 0;

    // detects header
    const firstRow = rows[0].map((cell) => cell.toLowerCase());
    const fIdx = firstRow.indexOf("female");
    const mIdx = firstRow.indexOf("male");

    if (fIdx !== -1 && mIdx !== -1) {
      // use headers if found
      startIndex = 1;
      for (let i = startIndex; i < rows.length; i++) {
        if (rows[i][fIdx]) femaleNames.push(rows[i][fIdx]);
        if (rows[i][mIdx]) maleNames.push(rows[i][mIdx]);
      }
    } else {
      // NO HEADER: assume [0] is female, [1] is male
      for (let i = 0; i < rows.length; i++) {
        if (rows[i][0]) femaleNames.push(rows[i][0]);
        if (rows[i][1]) maleNames.push(rows[i][1]);
      }
    }

    // train and export
    const customGenerator = new NameGenerator();
    customGenerator.train(femaleNames, maleNames);
    const binary = customGenerator.exportChains([], []);

    self.postMessage(
      {
        type: "TRAIN_SUCCESS",
        data: binary,
      },
      [binary.buffer],
    );
  } catch (error) {
    self.postMessage({
      type: "TRAIN_ERROR",
      data: {
        message:
          error instanceof Error
            ? error.message
            : "Unknown error occurred during processing",
      },
    });
  }
}

self.onmessage = async function (evt) {
  const { type, data } = evt.data;

  switch (type) {
    case "TRAIN":
      loadCSVAndSendGenerator(data);
      break;

    case "LOAD":
      // data is the year string
      const filePath = MODELS_DIR + YEAR_PREFIX + data + ".bin";
      const binary = await loadChainsBinary(filePath);

      self.postMessage(
        {
          type: "LOAD_SUCCESS",
          data: binary,
        },
        [binary.buffer],
      );
      break;
  }
};
