# Name-Generator
This is a project written for [my website](https://eiron.xyz/name-generator/), visit it for more information about how it works.

## Running the Project
### 1. Install Dependencies (Tailwind & Typescript)
```
npm install
```
### 2. Compile Files
```
npm run build
```
### 3. Uncompress Name Training Data
```
unzip names.zip
```
### 4. Train Models
#### To train on all years of name data
```
./save-all-models.sh
```
#### To train individually (2024 is the selected default)
```
node save-model.mjs names/yob2024.csv
```
### 5. Launch Webserver
```
live-server
```
