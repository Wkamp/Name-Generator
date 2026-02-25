import { NameGenerator, Genders } from "./NameGenerator.js";

const worker = new Worker("/dist/worker.js", { type: "module" });

// caches generators once loaded, so only loaded once
let generatorCache = new Map<string, NameGenerator>();
let currentGenerator: NameGenerator;

// toast for loading custom name dataset from user
function showToast(message: string, isError = false, duration = 2000): void {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const toast = document.createElement("div");

  toast.className = `px-6 py-3 rounded-lg shadow-2xl text-white font-medium mb-2 text-center max-w-md transition-all duration-500 transform ${
    isError ? "bg-red-600" : "bg-blue-600"
  }`;

  toast.textContent = message;
  toast.style.opacity = "0";
  toast.style.transform = "translateY(-20px)";

  container.appendChild(toast);

  // animate in
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      toast.style.opacity = "1";
      toast.style.transform = "translateY(0)";
    });
  });

  // animate out
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(-20px)";

    setTimeout(() => {
      toast.remove();
    }, 500);
  }, duration);
}

// renders name list
function renderNameList(listId: string, names: string[]): void {
  const htmlList = document.getElementById(listId);
  if (!htmlList) return;

  htmlList.innerHTML = "";
  const frag = document.createDocumentFragment();
  names.forEach((name) => {
    if (name && name !== "FAIL") {
      const li = document.createElement("li");
      li.className = "py-1";
      li.textContent = name;
      frag.appendChild(li);
    }
  });
  htmlList.appendChild(frag);
}

// renders markov order dropdown
function updateOrderDropdownUI(maxOrder: number): void {
  const orderSelector = document.getElementById(
    "orderSelector",
  ) as HTMLSelectElement;
  if (!orderSelector) return;

  const previousValue = orderSelector.value;
  orderSelector.innerHTML = "";

  for (let i = 1; i <= maxOrder; i++) {
    const opt = document.createElement("option");
    opt.value = i.toString();
    opt.textContent = i.toString();
    orderSelector.appendChild(opt);
  }

  // restore previous value if still valid, else default to 4
  if (parseInt(previousValue) <= maxOrder) {
    orderSelector.value = previousValue;
  } else {
    orderSelector.value = maxOrder >= 4 ? "4" : maxOrder.toString();
  }
}

// adds the customs dataset option to year dropdown, if user uploads file
function updateYearSelectorToCustom(
  selector: HTMLSelectElement,
  customValue: string,
) {
  let customOpt = selector.querySelector(
    `option[value="${customValue}"]`,
  ) as HTMLOptionElement;

  if (!customOpt) {
    customOpt = document.createElement("option");
    customOpt.value = customValue;

    // place at the top
    selector.insertBefore(customOpt, selector.firstChild);
  }

  customOpt.textContent = "Custom";
  selector.value = customValue;
}

function generateNamesAndUpdateUI(generator: NameGenerator) {
  // gets currently selected markov order
  const orderSelector = document.getElementById(
    "orderSelector",
  ) as HTMLSelectElement;
  if (!orderSelector || !generator) return;

  // update max order ui
  updateOrderDropdownUI(generator.maxOrder);

  // if selected order is valid (it should be), then use for generation
  let selectedOrder = parseInt(orderSelector.value) || 4;
  if (selectedOrder > generator.maxOrder) {
    selectedOrder = generator.maxOrder;
  }

  // generate 10 names per-gender
  let femaleNames = new Array(10);
  let maleNames = new Array(10);
  let neutralNames = new Array(10);

  for (let i = 0; i < 10; ++i) {
    femaleNames[i] = generator.generate(Genders.FEMALE, selectedOrder);
    maleNames[i] = generator.generate(Genders.MALE, selectedOrder);
    neutralNames[i] = generator.generate(Genders.NEUTRAL, selectedOrder);
  }

  // render names
  renderNameList("female-names", femaleNames);
  renderNameList("male-names", maleNames);
  renderNameList("both-names", neutralNames);
}

function updateGeneratorFromBinary(
  binary: Uint8Array,
  mapKey: string,
  updateGenerator: NameGenerator,
) {
  updateGenerator.importChains(binary);
  generatorCache.set(mapKey, updateGenerator);
}

async function main() {
  const yearSelector = document.getElementById(
    "yearSelector",
  ) as HTMLSelectElement;
  const orderSelector = document.getElementById(
    "orderSelector",
  ) as HTMLSelectElement;

  const generateButton = document.getElementById("generate");
  const uploadBtn = document.getElementById("nameUploadButton");
  const fileInput = document.getElementById("nameUpload") as HTMLInputElement;
  const loadingIndicator = document.getElementById("loadingIndicator");

  loadingIndicator?.classList.remove("hidden");

  // populates years dropdown
  yearSelector.innerHTML = "";
  const allOpt = document.createElement("option");
  allOpt.value = "all";
  allOpt.textContent = "All Years";
  yearSelector.appendChild(allOpt);

  for (let year = 2024; year >= 1880; year--) {
    const opt = document.createElement("option");
    opt.value = year.toString();
    opt.textContent = year.toString();
    yearSelector.appendChild(opt);
  }
  const defaultYear = "2024";
  yearSelector.value = defaultYear;

  // tell worker to load default year data
  worker.postMessage({ type: "LOAD", data: defaultYear });

  worker.onmessage = (evt) => {
    const { type, data } = evt.data;
    switch (type) {
      case "TRAIN_SUCCESS":
        let newTrainedGen = new NameGenerator();

        // key used for custom dataset in map
        const customKey = "custom";

        updateGeneratorFromBinary(data, customKey, newTrainedGen); // load data into new generator
        currentGenerator = newTrainedGen; // update currentGenerator to reference new

        updateYearSelectorToCustom(yearSelector, customKey);
        generateNamesAndUpdateUI(currentGenerator);

        break;

      case "TRAIN_ERROR":
        const error = data.message;
        showToast(`Error: ${error}`, true, 4000);

        break;

      case "LOAD_SUCCESS":
        let newLoadedGen = new NameGenerator();
        updateGeneratorFromBinary(data, yearSelector.value, newLoadedGen);

        currentGenerator = newLoadedGen;
        generateNamesAndUpdateUI(currentGenerator);

        break;
    }
    // regardless of result, loading/training done
    loadingIndicator?.classList.add("hidden");
  };

  // send worker to load csv and train model
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    loadingIndicator?.classList.remove("hidden");
    worker.postMessage({ type: "TRAIN", data: file });
  });

  generateButton?.addEventListener("click", (e) => {
    generateNamesAndUpdateUI(currentGenerator);
  });
  orderSelector?.addEventListener("change", (e) => {
    generateNamesAndUpdateUI(currentGenerator);
  });

  yearSelector.addEventListener("change", async () => {
    const selectedYear = yearSelector.value;

    loadingIndicator?.classList.remove("hidden");

    // gives browser time to remove loading indicator
    setTimeout(() => {
      let cached = generatorCache.get(selectedYear);

      if (cached) {
        currentGenerator = cached;
        generateNamesAndUpdateUI(currentGenerator);

        loadingIndicator?.classList.add("hidden");
      } else {
        worker.postMessage({ type: "LOAD", data: selectedYear });
      }
    }, 0);
  });

  // custom name data uploads
  const sleep = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  uploadBtn?.addEventListener("click", async () => {
    const toastTime = 2000; // ms
    showToast("Upload a .csv in 'Female, Male' format", false, toastTime);

    await sleep(toastTime);
    fileInput.click();
  });
}

main();
