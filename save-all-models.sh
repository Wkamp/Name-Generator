#!/bin/bash

DATA_DIR="names"

for year in {1880..2024}; do
  FILE="$DATA_DIR/yob$year.csv"

  if [ -f "$FILE" ]; then
    echo "------------------------------------------"
    echo "🚀 Processing Year: $year"
    node save-model.mjs "$FILE"
  else
    echo "⚠️  Skipping $year: $FILE not found."
  fi
done

echo "------------------------------------------"
echo "✅ All years 1880-2024 processed!"

echo "Processing yoball.csv"
node save-model.mjs "$DATA_DIR/yoball.csv"
echo "Done!"
