const starfield = document.querySelector(".starfield");
const starCount = Math.max(3, Math.round(innerWidth * innerHeight / 8000));
for (let i = 0; i < starCount; i++) {
    const star = document.createElement("span");
    const phase = Math.random();
    const period = 45 + Math.random() * 45;
    star.className = "star";
    star.style.left = Math.random() * 100 + "%";
    star.style.setProperty("--resting-top", phase * 100 + "%");
    star.style.opacity = String(0.10 + Math.random() * 0.32);
    star.style.setProperty("--period", period + "s");
    star.style.setProperty("--offset", -phase * period + "s");
    starfield.append(star);
}

const slider = document.getElementById("accuracy");
const value = document.getElementById("accuracy-value");

function updateValue() {
    value.textContent = `${slider.value}%`;
    slider.style.setProperty("--accuracy", slider.value + "%");
}

slider.addEventListener("input", updateValue);
updateValue();

const startButton = document.getElementById("start");
const startText = startButton.querySelector(".button-text");

// В running ответы доступны ползунку. Отмена нужна только в ручном режиме.
let state = "idle";

function canCancel() {
    return state === "running" && !autoMode.checked;
}

function setState(next, percent = 0) {
    state = next;
    startButton.classList.toggle("is-loading", state === "loading");
    startButton.classList.toggle("is-running", canCancel());
    startButton.disabled = state === "loading";
    startButton.style.setProperty("--progress", `${percent}%`);
    startText.textContent = state === "loading" ? `${percent}%` : canCancel() ? "Отменить" : "Запустить";
}

// Строка под заголовком: статус работы и ошибки
const statusLine = document.getElementById("status");
const READY_TEXT = statusLine.textContent;
const greeting = document.getElementById("greeting");

function updateGreeting() {
    const hour = new Date().getHours();
    greeting.textContent = hour < 6 ? "Доброй ночи :)" :
        hour < 12 ? "Доброе утро :)" :
        hour < 18 ? "Чем займёмся?" : "Добрый вечер :)";
}

updateGreeting();
setInterval(updateGreeting, 60_000);

function showStatus(text, isError = false) {
    statusLine.textContent = text;
    statusLine.classList.toggle("is-error", isError);
}

// Настройки хранятся только в этом браузере
const keyInput = document.getElementById("api-key");
const instruction = document.getElementById("instruction");
const keyGuide = document.getElementById("key-guide");
const deepseekGuide = document.getElementById("deepseek-guide");
const providers = Array.from(document.querySelectorAll("input[name=provider]"));
const geminiModel = document.getElementById("gemini-model");
const keyLabel = document.getElementById("key-label");
const keyFields = {gemini: "apiKey", deepseek: "deepseekApiKey", openai: "openaiApiKey", anthropic: "anthropicApiKey"};
const keys = Object.fromEntries(Object.keys(keyFields).map(id => [id, ""]));

function selectedProvider() {
    return providers.find(input => input.checked).value;
}

function updateProvider() {
    const provider = selectedProvider();
    geminiModel.hidden = provider !== "gemini";
    keyLabel.textContent = "API-ключ";
    keyInput.placeholder = "Впишите его сюда";
    keyInput.value = keys[provider];
    keyGuide.hidden = true;
    deepseekGuide.hidden = true;
    const link = deepseekGuide.querySelector("a");
    const keyPages = {deepseek: "https://platform.deepseek.com/api_keys", openai: "https://platform.openai.com/api-keys", anthropic: "https://platform.claude.com/settings/keys"};
    if (keyPages[provider]) {
        link.href = keyPages[provider];
        link.textContent = providerNames[provider] + " ↗";
    }
    instruction.textContent = "где его взять?";
    instruction.setAttribute("aria-expanded", "false");
}

for (const input of providers) {
    input.addEventListener("change", () => {
        chrome.storage.local.set({ provider: selectedProvider() });
        updateProvider();
    });
}
instruction.addEventListener("click", () => {
    const guide = selectedProvider() === "gemini" ? keyGuide : deepseekGuide;
    guide.hidden = !guide.hidden;
    instruction.setAttribute("aria-expanded", String(!guide.hidden));
    instruction.textContent = guide.hidden ? "где его взять?" : "Скрыть";
    if (!guide.hidden) instruction.closest(".key").scrollIntoView({ block: "start" });
});
const autoMode = document.getElementById("auto-mode");
const autoModel = document.getElementById("auto-model");
const modelInputs = Array.from(document.querySelectorAll("input[name=model]:not(#auto-model)"));

chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).then(() =>
    chrome.storage.local.get([...Object.values(keyFields), "provider", "askProvider", "accuracy", "autoMode", "autoModel", "model"])
).then(saved => {
    for (const [id, field] of Object.entries(keyFields)) keys[id] = saved[field] ?? "";
    const provider = providers.find(input => input.value === saved.provider);
    if (provider) provider.checked = true;
    updateProvider();
    const askProvider = askProviders.find(input => input.value === saved.askProvider);
    if (askProvider) askProvider.checked = true;
    updateAskProvider();
    slider.value = saved.accuracy ?? slider.value;
    autoMode.checked = saved.autoMode ?? autoMode.checked;
    if (saved.autoModel === false) (modelInputs.find(input => input.value === saved.model) ?? modelInputs[0]).checked = true;
    else autoModel.checked = true;
    updateValue();
});
keyInput.addEventListener("input", () => {
    const provider = selectedProvider();
    keys[provider] = keyInput.value.trim();
    if (selectedAskProvider() === provider) askKey.value = keys[provider];
    chrome.storage.local.set({ [keyFields[provider]]: keys[provider] });
});
document.getElementById("refresh-key").addEventListener("click", () => {
    const provider = selectedProvider();
    keys[provider] = "";
    if (selectedAskProvider() === provider) askKey.value = "";
    keyInput.value = "";
    chrome.storage.local.remove(keyFields[provider]);
    keyInput.focus(); // можно сразу вставить новый
});
slider.addEventListener("change", () => chrome.storage.local.set({ accuracy: Number(slider.value) }));
autoMode.addEventListener("change", () => chrome.storage.local.set({ autoMode: autoMode.checked }));
autoModel.addEventListener("change", () => chrome.storage.local.set({ autoModel: autoModel.checked }));

// Выбор модели вручную выключает автоматический
for (const input of modelInputs) {
    input.addEventListener("click", () => {
        autoModel.checked = false;
        chrome.storage.local.set({ model: input.value, autoModel: false });
    });
}

// Автоматический выбор всегда начинает с Gemini Flash-Lite.
function chooseModel(questions) {
    if (!autoModel.checked) return modelInputs.find(input => input.checked).value;
    return "fast";
}

// Точный прогресс Gemini не сообщает: проценты плавно замедляются к 95, пока ждём ответ.
// Возвращает функцию остановки.
function startProgress() {
    const startedAt = performance.now();
    let frame;

    function tick() {
        const seconds = (performance.now() - startedAt) / 1000;
        setState("loading", Math.round(95 * (1 - Math.exp(-seconds / 6))));
        frame = requestAnimationFrame(tick);
    }

    tick();
    return () => cancelAnimationFrame(frame);
}

const MAX_CONTEXT_LENGTH = 50_000;

// Просит content.js собрать вопросы и текст на активной вкладке, включая все iframe (H5P обычно внутри них)
async function collectPage(tabId, platform = "moodle") {
    const frames = await chrome.webNavigation.getAllFrames({ tabId });
    const results = await Promise.allSettled(frames.map(async ({ frameId }) => {
        const { questions, reading, context, url, pages } = await chrome.tabs.sendMessage(tabId, { action: "collect", platform }, { frameId });
        return {
            questions: questions.map(item => ({ ...item, tabId, frameId, platform })), // чтобы знать, где потом отвечать
            reading,
            url: frameId === 0 ? url : null,
            pages: frameId === 0 ? pages : null,
            context: frameId === 0 || questions.length > 0 ? context : "", // без рекламных и прочих фреймов
        };
    }));

    // Часть фреймов может не ответить, ошибка — только если молчат все:
    // content.js нет на служебных страницах и на вкладках, открытых до обновления расширения
    const answered = results.filter(result => result.status === "fulfilled");
    if (answered.length === 0) throw new Error("Обнови страницу с тестом", { cause: results[0]?.reason });

    const questions = answered.flatMap(result => result.value.questions);
    if (questions.length === 0) throw new Error(platform !== "moodle"
        ? "На этой странице нет распознанных вопросов. Открой «Вопрос по экрану»."
        : "Вопросы не найдены");

    const readings = answered.map(result => result.value.reading).filter(Boolean);
    const reading = readings.find(item => item.text);
    const url = answered.find(result => result.value.url)?.value.url;
    if (reading) console.log(`Reading: ${reading.title} (${reading.url})`);
    else if (platform === "moodle" && !quizPage(url)) console.warn("Reading не найден, берём текст страницы с тестом", readings);

    const context = reading?.text ?? answered.map(result => result.value.context).filter(Boolean).join("\n\n");
    const pages = answered.find(result => result.value.pages)?.value.pages ?? [];
    return { questions, context: context.slice(0, MAX_CONTEXT_LENGTH), url, pages, hasReading: Boolean(reading) };
}

let answers = []; // последние ответы Gemini
let activeQuiz = null;
let requestId = 0;

function quizPage(address) {
    if (!address) return null;
    const url = new URL(address);
    if (!url.pathname.endsWith("/mod/quiz/attempt.php")) return null;
    const attempt = url.searchParams.get("attempt");
    const page = Number(url.searchParams.get("page") ?? 0);
    if (!attempt || !Number.isSafeInteger(page) || page < 0) return null;
    return { origin: url.origin, path: url.pathname, attempt, page };
}

chrome.webNavigation.onCompleted.addListener(details => {
    if (details.frameId === 0 && details.tabId === undoTarget?.tabId) {undoTarget = null; undoButton.hidden = true;}
    if (details.frameId === 0 && details.tabId === reportTabId) clearReport();
    if (!activeQuiz || details.frameId !== 0 || details.tabId !== activeQuiz.tabId) return;
    const next = quizPage(details.url);
    if (!next || next.origin !== activeQuiz.origin || next.path !== activeQuiz.path || next.attempt !== activeQuiz.attempt) {
        activeQuiz = null;
        requestId++;
        answers = [];
        setState("idle");
        showStatus(READY_TEXT);
        return;
    }
    activeQuiz.page = next.page;
    if (activeQuiz.prepared) applyCachedPage(details.tabId, next.page).catch(error => showStatus(error.message, true));
    else start(details.tabId);
});

// Mark the Words: превращает задание в отдельные вопросы, по одному на слово.
// Ошибка здесь — пропущенное слово: за лишние H5P вычитает баллы
function splitMarks(item) {
    const words = Array.from(item.question.matchAll(/\[(\d+)\](\S+)/g), match => match[2].toLowerCase());
    const isSame = (i, word) => words[i]?.startsWith(word.trim().toLowerCase());

    // Gemini может немного ошибиться в номере, поэтому ищем слово рядом
    const indexes = item.marks.map(({ index, word }) =>
        [0, 1, -1, 2, -2, 3, -3].map(shift => index + shift).find(i => isSame(i, word))
    );
    const found = [...new Set(indexes)].filter(i => i !== undefined);
    if (found.length === 0) return [{ ...item, right: [], wrong: [], order: 0 }];

    return found.map(wordIndex => ({ ...item, wordIndex, right: [words[wordIndex]], wrong: [""], order: Math.random() }));
}

// Делит варианты на верные и неверные. Случайность выбирается один раз на ответ Gemini,
// чтобы при движении ползунка менялось только нужное число вопросов
function prepareAnswer(item) {
    const normalize = text => text.replace(/\s+/g, " ").trim().toLowerCase();
    const correct = item.correct.map(normalize);

    if (item.isMark) return splitMarks(item);

    if (item.isDrag) {
        const findWord = text => item.answers.find(word => normalize(word) === normalize(text));
        return {
            ...item,
            right: item.correct.slice(0, 1).map(findWord).filter(Boolean),
            wrong: [findWord(item.wrongBlank) ?? ""], // окончательно слово выберет assignWrongWords
            order: Math.random(),
        };
    }

    if (item.isBlank) {
        const isWrong = item.wrongBlank.trim() !== "" && !correct.includes(normalize(item.wrongBlank));
        return {
            ...item,
            right: item.correct.slice(0, 1).map(text => text.trim()).filter(Boolean),
            wrong: isWrong ? [item.wrongBlank.trim()] : [],
            order: Math.random(),
        };
    }

    const isRight = option => correct.includes(option.toLowerCase());
    const wrong = item.answers.filter(option => !isRight(option));

    return {
        ...item,
        right: item.answers.filter(isRight),
        wrong: wrong.length > 0 ? [wrong[Math.floor(Math.random() * wrong.length)]] : [],
        order: Math.random(),
    };
}

// Drag the Words: каждое слово одно, поэтому для ошибок берём то, что не занято верными ответами.
// Если подходящего слова нет, место остаётся пустым
function assignWrongWords(plan) {
    for (const key of new Set(plan.filter(item => item.isDrag).map(item => `${item.page}:${item.frameId}:${item.group}`))) {
        const items = plan.filter(item => item.isDrag && `${item.page}:${item.frameId}:${item.group}` === key);
        const needed = new Set(items.map(item => item.right[0]));
        const free = [...items[0].answers];
        const take = word => free.includes(word) && free.splice(free.indexOf(word), 1);

        items.filter(item => item.isRight).forEach(item => take(item.select[0]));
        for (const item of items.filter(item => !item.isRight)) {
            const suitable = free.filter(word => word !== item.right[0]);
            const word = suitable.find(word => word === item.wrong[0])
                ?? suitable.find(word => !needed.has(word)) // лишнее слово
                ?? suitable[0]
                ?? "";
            take(word);
            item.select = [word];
        }
    }
    return plan;
}

// Решает, где ответить верно, а где нет. Если процент не набирается ровно, верных будет больше
function planAnswers(items, percent, answeredBefore = 0, rightBefore = 0) {
    const questions = items.filter(item => item.right.length > 0);
    const rightNeeded = Math.max(0, Math.ceil((answeredBefore + questions.length) * percent / 100) - rightBefore);
    const wrongCount = Math.max(0, questions.length - rightNeeded);
    const mistakes = new Set(questions
        .filter(item => item.wrong.length > 0)
        .sort((a, b) => a.order - b.order)
        .slice(0, wrongCount));

    return assignWrongWords(questions.map(item => {
        const isRight = !mistakes.has(item);
        return { ...item, isRight, select: isRight ? item.right : item.wrong };
    }));
}

const report = document.getElementById("question-report");
const counts = document.getElementById("question-counts");
const list = document.getElementById("question-list");
const reason = document.getElementById("question-reason");
let reportGeneration = 0;
let reportTabId = null;

function clearReport() {
    reportGeneration++;
    reportTabId = null;
    report.hidden = true;
    list.replaceChildren();
    reason.textContent = "";
}

function questionKey(item) {
    return [item.frameId, item.index, item.wordIndex ?? ""].join("/");
}

function missingAnswer(item) {
    if (item.isMark) return "Не удалось сопоставить отмеченные слова с текстом.";
    if (!item.correct?.length) return "Модель не вернула ответ.";
    return "Ответ модели не совпал с доступными вариантами или полем.";
}

function renderReport(items, outcomes, action, failure = "") {
    if (!items.length) { clearReport(); return; }
    reportTabId = items[0].tabId;
    const groups = new Map();
    for (const item of items) {
        const key = item.frameId + "/" + item.index;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
    }
    let filled = 0, skipped = 0, hinted = 0;
    list.replaceChildren();
    reason.textContent = "";
    for (const group of groups.values()) {
        const item = group[0];
        const unknown = action === "hints" && group.some(q => outcomes.get(questionKey(q)) === null);
        const problem = failure || (outcomes && group.map(q => {
            if (!q.right?.length) return missingAnswer(q);
            return outcomes.has(questionKey(q)) ? outcomes.get(questionKey(q)) : "Поле не обработано.";
        }).find(Boolean));
        const li = document.createElement("li");
        if (problem) {
            skipped++;
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = "Пропущено · " + item.question;
            button.onclick = async () => {
                reason.textContent = problem;
                try {
                    const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
                    if (tab?.id !== item.tabId) throw Error();
                    const response = await chrome.tabs.sendMessage(item.tabId, {action:"locate", platform:item.platform, question:item}, {frameId:item.frameId});
                    if (!response?.found) throw Error();
                } catch {
                    if (button.isConnected) reason.textContent = problem + " Вопрос больше не доступен на этой странице.";
                }
            };
            li.append(button);
        } else {
            const status = !outcomes ? "Ожидает ответа" : unknown ? "Статус подсказки неизвестен" : action === "answer" ? "Заполнено" : "Подсказка";
            if (outcomes && action === "answer") filled++;
            if (action === "hints" && !unknown) hinted++;
            li.textContent = status + " · " + item.question;
        }
        list.append(li);
    }
    counts.textContent = "Найдено " + groups.size + " · Заполнено " + filled + " · Пропущено " + skipped;
    if (action === "hints") counts.textContent += " · С подсказкой " + hinted;
    document.getElementById("review-note").hidden = !items.some(item => item.reviewFallback);
    report.hidden = false;
}

const undoButton = document.getElementById("undo-fill");
let undoTarget = null;
async function restoreUndoButton(tabId, detectionId) {
    const key = "undo:" + tabId;
    const id = (await chrome.storage.session.get(key))[key];
    if (!id || detectionId !== detection) return;
    const frames = await chrome.webNavigation.getAllFrames({tabId});
    const available = await Promise.all((frames ?? []).map(async ({frameId}) => {
        const status = await chrome.tabs.sendMessage(tabId, {action:"undoStatus", fillId:id}, {frameId}).catch(() => null);
        return status?.available ? frameId : null;
    }));
    const matches = available.filter(frameId => frameId !== null);
    if (detectionId !== detection || !matches.length || undoTarget?.tabId === tabId) return;
    undoTarget = {tabId, id, frames:new Set(matches)};
    undoButton.hidden = false;
}
undoButton.onclick = async () => {
    const target = undoTarget;
    if (!target || undoButton.disabled) return;
    undoButton.disabled = true;
    try {
        const [tab] = await chrome.tabs.query({currentWindow:true, active:true});
        if (tab?.id !== target.tabId) return;
        ++reportGeneration;
        const results = await Promise.allSettled([...target.frames].map(frameId =>
            chrome.tabs.sendMessage(target.tabId, {action:"undoFill", fillId:target.id}, {frameId})));
        if (undoTarget !== target) return;
        await chrome.storage.session.remove("undo:" + target.tabId);
        const partial = results.some(r => r.status === "rejected" || !r.value || r.value.skipped);
        activeQuiz = null;
        answers = [];
        clearReport();
        setState("idle");
        showStatus(partial ? "Отмена завершена частично. Проверь изменённые или недоступные поля." : "Исходные ответы восстановлены", partial);
    } finally {
        if (undoTarget === target) {undoTarget = null; undoButton.hidden = true;}
        undoButton.disabled = false;
    }
};

async function applyToFrames(items, action, fillId) {
    const generationAtStart = reportGeneration;
    const outcomes = new Map();
    const done = [];
    let shown = 0;
    let unconfirmed = false;
    await Promise.all([...new Set(items.map(item => item.frameId))].map(async frameId => {
        const questions = items.filter(item => item.frameId === frameId);
        const first = questions[0];
        try {
            const result = await chrome.tabs.sendMessage(first.tabId, {action, platform:first.platform, questions, fillId}, {frameId});
            if (result?.undoAvailable && action === "answer" && reportGeneration === generationAtStart) {
                if (undoTarget?.id !== fillId) {
                    undoTarget = {id:fillId, tabId:first.tabId, frames:new Set()};
                    void chrome.storage.session.set({["undo:" + first.tabId]:fillId});
                }
                undoTarget.frames.add(frameId);
                undoButton.hidden = false;
            }
            // Старый обработчик сообщает только общее количество подсказок во фрейме.
            if (action === "hints" && !Array.isArray(result?.selected) && Number.isInteger(result?.shown)) {
                const eligible = questions.filter(item => item.right.length);
                const count = Math.max(0, Math.min(eligible.length, result.shown));
                shown += count;
                for (const item of eligible) {
                    if (count === eligible.length) outcomes.set(questionKey(item), "");
                    else if (!count) outcomes.set(questionKey(item), "Не удалось показать подсказку у поля.");
                    else { outcomes.set(questionKey(item), null); unconfirmed = true; }
                }
                return;
            }
            questions.forEach((item, index) => {
                const success = result?.selected?.[index];
                if (success) done.push(item);
                if (success && action === "hints") shown++;
                outcomes.set(questionKey(item), success ? "" : action === "answer"
                    ? "Поле не подтвердило заполнение." : "Не удалось показать подсказку у поля.");
            });
        } catch {
            for (const item of questions) outcomes.set(questionKey(item), "Фрейм с вопросом недоступен.");
        }
    }));
    return {outcomes, done, shown, unconfirmed};
}

// Автоматический режим: отмечает варианты на странице с учётом процента правильности
async function selectOnPage() {
    if (activeQuiz?.prepared) {
        await applyCachedPage(activeQuiz.tabId, activeQuiz.page);
        return;
    }
    const page = activeQuiz?.page;
    const previousPages = [...(activeQuiz?.completedPages ?? new Map())]
        .filter(([number]) => number !== page)
        .map(([, counts]) => counts);
    const answeredBefore = previousPages.reduce((sum, counts) => sum + counts.answered, 0);
    const rightBefore = previousPages.reduce((sum, counts) => sum + counts.right, 0);
    const plan = planAnswers(answers, Number(slider.value), answeredBefore, rightBefore);
    const generation = ++reportGeneration;
    const {outcomes, done} = await applyToFrames(plan, "answer", crypto.randomUUID());
    if (generation !== reportGeneration) return;
    renderReport(answers, outcomes, "answer");
    const right = done.filter(item => item.isRight).length;
    if (activeQuiz && activeQuiz.page === page) {
        activeQuiz.completedPages.set(page, { answered: done.length, right });
    }
    if (state === "running") showStatus(`Отмечено ${done.length} из ${answers.length}, верно ${right}`);
}

// В ручном режиме показываем все ответы Gemini независимо от процента.
async function updateHints(clear = false) {
    const current = answers;
    if (!clear) {
        const generation = ++reportGeneration;
        const {outcomes, shown, unconfirmed} = await applyToFrames(current, "hints");
        if (generation !== reportGeneration || answers !== current) return;
        renderReport(current, outcomes, "hints");
        if (unconfirmed) {
            counts.textContent = "Подсвечено " + shown + " из " + current.length;
            reason.textContent = "Для части вопросов доступен только общий счётчик. Обнови вкладку для подробного отчёта.";
        }
        showStatus("Подсвечено " + shown + " из " + current.length);
        return;
    }
    const frames = new Set(current.map(item => item.frameId));
    await Promise.allSettled([...frames].map(frameId => {
        const first = current.find(item => item.frameId === frameId);
        return chrome.tabs.sendMessage(first.tabId, {action:"clearHints", platform:first.platform}, {frameId});
    }));
}

window.addEventListener("pagehide", () => {
    if (canCancel()) updateHints(true);
});

// Режим и процент можно поменять и после того, как ответы уже готовы
for (const control of [autoMode, slider]) {
    control.addEventListener("change", () => {
        if (state !== "running") return;
        if (control === autoMode) {
            setState(state);
            updateHints(autoMode.checked);
        }
        if (autoMode.checked) selectOnPage();
    });
}

function waitForNavigation(tabId, acceptsUrl) {
    let cancel;
    const promise = new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(new Error("Страница Moodle не загрузилась")), 30_000);
        function cleanup() {
            clearTimeout(timer);
            chrome.webNavigation.onCompleted.removeListener(onCompleted);
            chrome.webNavigation.onErrorOccurred.removeListener(onError);
        }
        cancel = cleanup;
        function finish(error, url) {
            cleanup();
            if (error) reject(error);
            else resolve(url);
        }
        function onCompleted(details) {
            if (details.tabId === tabId && details.frameId === 0 && acceptsUrl(details.url)) finish(null, details.url);
        }
        function onError(details) {
            if (details.tabId === tabId && details.frameId === 0) finish(new Error("Не удалось открыть страницу Moodle"));
        }
        chrome.webNavigation.onCompleted.addListener(onCompleted);
        chrome.webNavigation.onErrorOccurred.addListener(onError);
    });
    return { promise, cancel };
}

async function collectWorkerPage(tabId) {
    for (let attempt = 0; attempt < 20; attempt++) {
        try {
            return await collectPage(tabId);
        } catch (error) {
            if (attempt === 19) throw error;
            await new Promise(resolve => setTimeout(resolve, 250));
        }
    }
}

async function applyCachedPage(tabId, page) {
    const current = activeQuiz;
    const items = current.prepared.filter(item => item.page === page);
    if (!items.length) throw new Error("Для этой страницы ответы не найдены");
    answers = items;
    if (!autoMode.checked) {
        await updateHints();
        return;
    }
    const plan = planAnswers(current.prepared, Number(slider.value)).filter(item => item.page === page);
    const generation = ++reportGeneration;
    const fillId = crypto.randomUUID();
    for (let attempt = 0; attempt < 20; attempt++) {
        if (generation !== reportGeneration || activeQuiz !== current || current.page !== page) return;
        const {outcomes, done} = await applyToFrames(plan, "answer", fillId);
        if (generation !== reportGeneration || activeQuiz !== current || current.page !== page) return;
        if (done.length === plan.length || attempt === 19) {
            renderReport(items, outcomes, "answer");
            showStatus("Страница " + (page + 1) + " · отмечено " + done.length);
            return;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
    }
}

async function prepareWholeQuiz(sourceUrl, apiKey, provider, sourceTabId) {
    const generation = requestId;
    const sourceQuiz = quizPage(sourceUrl);
    const first = await collectPage(sourceTabId);
    const pages = new Set(first.pages?.length ? first.pages : [sourceQuiz.page]);
    const visited = new Set();
    const questions = [];
    let readingContext = first.hasReading ? first.context : "";
    let workerTab;

    try {
        while (visited.size < pages.size) {
            if (visited.size >= 100) throw new Error("Тест содержит больше 100 страниц");
            const page = Math.min(...[...pages].filter(number => !visited.has(number)));
            visited.add(page);
            let collected = first;
            if (page !== sourceQuiz.page) {
                if (!workerTab) workerTab = await chrome.tabs.create({ url: "about:blank", active: false });
                const address = new URL(sourceUrl);
                if (page === 0) address.searchParams.delete("page");
                else address.searchParams.set("page", String(page));
                const load = waitForNavigation(workerTab.id, url => {
                    const opened = quizPage(url);
                    return opened?.origin === sourceQuiz.origin && opened.path === sourceQuiz.path
                        && opened.attempt === sourceQuiz.attempt && opened.page === page;
                });
                try {
                    await chrome.tabs.update(workerTab.id, { url: address.href });
                    await load.promise;
                } catch (error) {
                    load.cancel();
                    throw error;
                }
                collected = await collectWorkerPage(workerTab.id);
            }
            if (quizPage(collected.url)?.page !== page) throw new Error("Moodle открыл другую страницу теста");
            for (const discovered of collected.pages ?? []) pages.add(discovered);
            showStatus(`Собираю вопросы: страница ${page + 1} из ${pages.size}`);
            if (collected.hasReading) readingContext = collected.context;
            questions.push(...collected.questions.map(item => ({ ...item, page, tabId:sourceTabId })));
        }

        const context = readingContext || first.context;
        showStatus(`Ищу ответы на ${questions.length} вопросов`);
        if (generation !== requestId) return;
        const visible = questions.filter(q => q.page === sourceQuiz.page);
        renderReport(visible);
        let result;
        try {
            result = await askQuestions(provider, apiKey, questions, context, () => {
                if (generation === requestId) showStatus("Перепроверяю ответы…");
            });
        } catch (error) {
            if (generation !== requestId) return;
            renderReport(visible, null, null, error.message);
            throw error;
        }
        if (generation !== requestId) return;
        const prepared = result.flatMap(prepareAnswer);

        activeQuiz = { ...sourceQuiz, tabId: sourceTabId, prepared };
        setState("running");
        await applyCachedPage(sourceTabId, sourceQuiz.page);
    } finally {
        if (workerTab) await chrome.tabs.remove(workerTab.id);
    }
}
async function start(tabId) {
    clearReport();
    let platform = "moodle";
    if (!tabId) activeQuiz = null;
    const provider = selectedProvider();
    const apiKey = keyInput.value.trim();
    const currentRequest = ++requestId;
    if (!tabId) {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        tabId = tab?.id;
        if (!platformContext?.selected || !platformList.hidden || platformContext.tabId !== tabId ||
            !tab?.url || new URL(tab.url).origin !== platformContext.origin) {
            showStatus("Сначала подтверди платформу", true);
            return;
        }
        platform = platformContext.selected;

    }
    if (!tabId) {
        showStatus("Не найдена активная вкладка", true);
        return;
    }
    if (!apiKey) {
        showStatus(`Сначала вставь ключ ${providerNames[provider]}`, true);
        keyInput.focus();
        return;
    }
    if (platform === "moodle" && !activeQuiz) {
        const frames = await chrome.webNavigation.getAllFrames({ tabId }).catch(() => []);
        const url = frames.find(frame => frame.frameId === 0)?.url;
        if (quizPage(url)) {
            setState("loading");
            try {
                await prepareWholeQuiz(url, apiKey, provider, tabId);
            } catch (error) {
                console.error(error);
                activeQuiz = null;
                setState("idle");
                showStatus(error.message, true);
            }
            return;
        }
    }
    showStatus(activeQuiz ? `Ищу ответы: страница ${activeQuiz.page + 1}` : "Ищу ответы");
    const stopProgress = startProgress();

    try {
        const { questions, context, url, hasReading } = await collectPage(tabId, platform);
        if (currentRequest !== requestId) return;
        const page = platform === "moodle" ? quizPage(url) : null;
        const readingContext = hasReading ? context : activeQuiz?.readingContext;
        activeQuiz = page ? {
            ...page,
            tabId,
            readingContext,
            completedPages: activeQuiz?.completedPages ?? new Map(),
        } : null;
        const questionContext = readingContext || context;
        renderReport(questions);
        let result;
        try {
            result = await askQuestions(provider, apiKey, questions, questionContext, () => {
                if (currentRequest === requestId) showStatus("Перепроверяю ответы…");
            });
        } catch (error) {
            if (currentRequest === requestId) renderReport(questions, null, null, error.message);
            throw error;
        }
        if (currentRequest !== requestId) return;
        answers = result.flatMap(prepareAnswer);

        stopProgress();
        setState("loading", 100);
        await new Promise(resolve => setTimeout(resolve, 200)); // чтобы «100%» успели увидеть
        if (currentRequest !== requestId) return;
        setState("running");
        showStatus("Ответы готовы");
        if (autoMode.checked) await selectOnPage();
        else await updateHints();
    } catch (error) {
        if (currentRequest !== requestId) return;
        console.error(error, error.cause);
        setState("idle");
        showStatus(error.message, true);
    } finally {
        stopProgress();
    }
}

startButton.addEventListener("click", () => {
    if (canCancel()) {
        activeQuiz = null;
        requestId++;
        clearReport();
        updateHints(true);
        setState("idle");
        showStatus(READY_TEXT);
    } else {
        start();
    }
});

const testTab = document.getElementById("test-tab");
const askTab = document.getElementById("ask-tab");
const testView = document.getElementById("test-view");
const askView = document.getElementById("ask-view");
const askKey = document.getElementById("ask-key");
const askQuestion = document.getElementById("ask-question");
const askAnswer = document.getElementById("ask-answer");
const askButton = document.getElementById("ask-start");
const platformNames = { moodle: "Moodle", blackboard: "Blackboard", ios: "ИОС РТА", onec: "1С:Электронное обучение" };
const platformStatus = document.getElementById("platform-status");
const platformConfirm = document.getElementById("platform-confirm");
const platformChange = document.getElementById("platform-change");
const platformList = document.getElementById("platform-list");
const platformSelect = document.getElementById("platform-select");
let platformContext = null;
let detection = 0;
const preflightButton = document.getElementById("preflight-check");
const preflightResults = document.getElementById("preflight-results");
let preflightGeneration = 0;

function addPreflightResult(label, detail, ready = false) {
    const item = document.createElement("li");
    item.textContent = `${label}: ${detail}`;
    item.classList.toggle("is-ready", ready);
    preflightResults.append(item);
}

function resetPreflight() {
    preflightGeneration++;
    preflightResults.replaceChildren();
    preflightButton.disabled = false;
    preflightButton.textContent = "Проверить";
}

async function checkReadiness() {
    const current = ++preflightGeneration;
    const provider = selectedProvider();
    const key = keyInput.value.trim();
    preflightButton.disabled = true;
    preflightButton.textContent = "Проверяю…";
    preflightResults.replaceChildren();
    addPreflightResult("Сервис", providerNames[provider], true);

    const [tab] = await chrome.tabs.query({currentWindow: true, active: true}).catch(() => []);
    if (current !== preflightGeneration) return;
    const platform = platformContext?.selected;
    const validPage = tab?.id === platformContext?.tabId && platformNames[platform] &&
        /^https?:\/\//.test(tab.url ?? "") && new URL(tab.url).origin === platformContext.origin;
    if (!validPage) {
        addPreflightResult("Страница", "подтверди платформу на открытой вкладке");
    } else {
        addPreflightResult("Платформа", platformNames[platform], true);
        try {
            const {questions} = await collectPage(tab.id, platform);
            if (current !== preflightGeneration) return;
            const count = new Set(questions.map(item => `${item.frameId}/${item.index}`)).size;
            addPreflightResult("Вопросы", `найдено ${count}`, true);
        } catch (error) {
            if (current !== preflightGeneration) return;
            addPreflightResult("Вопросы", error.message || "не удалось проверить страницу");
        }
    }

    if (key) {
        try {
            const result = await checkProviderKey(provider, key, chooseModel([]), false);
            if (current !== preflightGeneration) return;
            addPreflightResult("API-ключ", result, true);
        } catch (error) {
            if (current !== preflightGeneration) return;
            addPreflightResult("API-ключ", error.message || "проверка не прошла");
        }
    } else {
        addPreflightResult("API-ключ", "введи ключ выбранного сервиса");
    }
    if (current !== preflightGeneration) return;
    addPreflightResult("Поля", "причины пропусков появятся в списке вопросов после запуска");
    preflightButton.disabled = false;
    preflightButton.textContent = "Проверить снова";
}

preflightButton.addEventListener("click", checkReadiness);
for (const input of [...providers, keyInput, autoModel, ...modelInputs]) {
    input.addEventListener(input === keyInput ? "input" : "change", resetPreflight);
}

function showPlatformList() {
    if (!platformContext) return;

    openPlatformGate("Выберите платформу", platformList);
    platformSelect.querySelector("button").focus();
}

function showSelection(name) {
    if (platformGate.open) platformGate.close();
    platformList.hidden = platformConfirm.hidden = true;
    platformChange.hidden = false;
    platformStatus.textContent = "Платформа: " + platformNames[name];
}

const platformGate = document.getElementById("platform-gate");
const gateOptions = document.getElementById("gate-options");
const gateClose = document.getElementById("gate-close");
function dismissPlatformList() {
    detection++;
    platformGate.close();
    if (!platformNames[platformContext?.selected]) {
        platformStatus.textContent = "Платформа не выбрана";
    }
    platformChange.hidden = false;
    platformChange.focus();
}
gateClose.onclick = dismissPlatformList;
platformGate.addEventListener("cancel", event => {
    event.preventDefault();
    dismissPlatformList();
});
function openPlatformGate(title, controls) {
    document.getElementById("gate-title").textContent = title;
    for (const section of [gateOptions, platformList, platformConfirm]) section.hidden = section !== controls;
    if (!platformGate.open) platformGate.showModal();
}
document.getElementById("gate-manual").onclick = showPlatformList;

async function detectPlatform() {
    resetPreflight();
    const generation = ++detection;
    platformContext = null;
    platformList.hidden = platformConfirm.hidden = true;
    platformChange.hidden = false;
    platformStatus.textContent = "Определяю платформу…";
    openPlatformGate("Определяю платформу…");
    const [tab] = await chrome.tabs.query({currentWindow: true, active: true});
    if (generation !== detection) return;
    if (!tab?.url || !/^https?:\/\//.test(tab.url)) {
        openPlatformGate("Откройте страницу учебной платформы");
        return;
    }
    const url = new URL(tab.url);
    restoreUndoButton(tab.id, generation).catch(console.warn);
    const key = "platform:" + url.origin;
    const saved = (await chrome.storage.local.get(key))[key];
    let guess = null;
    if (["bb.kai.ru", "bb.spbu.ru", "bb2.spbu.ru"].includes(url.hostname) ||
        url.hostname.endsWith(".blackboard.com") && url.pathname.startsWith("/ultra/") ||
        /^\/(?:webapps\/(?:blackboard|portal|assessment)\/|bbcswebdav\/)/i.test(url.pathname)) guess = "blackboard";
    else if (url.hostname === "ios.customs-academy.ru") guess = "ios";
    else if (url.pathname.includes("/mod/quiz/") || url.hostname.split(".").includes("moodle")) guess = "moodle";
    else if (!saved) guess = await chrome.tabs.sendMessage(tab.id, {action:"identifyPlatform"}, {frameId:0}).catch(() => null);
    if (generation !== detection) return;
    platformContext = {tabId:tab.id, origin:url.origin, key, guess, selected:saved};
    if (!platformNames[saved] && !platformNames[guess]) {
        openPlatformGate("Откройте страницу учебной платформы", gateOptions);
        return;
    }
    if (platformNames[saved]) showSelection(saved);
    else if (platformNames[guess]) {
        openPlatformGate("Это " + platformNames[guess] + "?", platformConfirm);
        document.getElementById("platform-yes").focus();
    }
}

function confirmPlatform(name) {
    if (!platformContext || !platformNames[name]) return;
    resetPreflight();
    platformContext.selected = name;
    chrome.storage.local.set({[platformContext.key]:name});
    showSelection(name);
}
document.getElementById("platform-yes").onclick = () => confirmPlatform(platformContext?.guess);
document.getElementById("platform-no").onclick = showPlatformList;
platformChange.onclick = () => {
    if (platformContext) showPlatformList();
    else detectPlatform();
};
for (const [id, name] of Object.entries(platformNames)) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    button.onclick = () => confirmPlatform(id);
    platformSelect.append(button);
}
chrome.tabs.onActivated.addListener(({tabId}) => {
    undoButton.hidden = undoTarget?.tabId !== tabId;
    if (reportTabId !== tabId) clearReport();
    detectWhenIntroEnds();
});
chrome.tabs.onUpdated.addListener((id, change, tab) => {
    if (tab.active && (change.url || change.status === "complete")) detectWhenIntroEnds();
});
let introPending = true;
function detectWhenIntroEnds() {
    if (!introPending) detectPlatform();
}
const introAnimations = document.querySelector(".intro").getAnimations();
Promise.allSettled(introAnimations.map(animation => animation.finished)).then(() => {
    introPending = false;
    detectPlatform();
});
const askProviders = Array.from(document.querySelectorAll('input[name="ask-provider"]'));
const askKeyLabel = document.getElementById("ask-key-label");
const askDataNote = document.getElementById("ask-data-note");

function selectedAskProvider() {
    return askProviders.find(input => input.checked).value;
}

function updateAskProvider() {
    const provider = selectedAskProvider();
    const name = providerNames[provider];
    askKeyLabel.textContent = `Ключ ${name}`;
    askKey.placeholder = `API-ключ ${name}`;
    askKey.value = keys[provider];
    askButton.textContent = `Спросить ${name}`;
    askDataNote.textContent = `Снимок для ответа и перепроверки отправляется в ${name}.`;
    askAnswer.textContent = "";
}

for (const input of askProviders) {
    input.addEventListener("change", () => {
        chrome.storage.local.set({ askProvider: selectedAskProvider() });
        updateAskProvider();
    });
}

for (const tab of [testTab, askTab]) {
    tab.addEventListener("click", () => {
        const asking = tab === askTab;
        testView.hidden = asking;
        askView.hidden = !asking;
        testTab.setAttribute("aria-selected", String(!asking));
        askTab.setAttribute("aria-selected", String(asking));
        if (asking) askQuestion.focus();
    });
}

askKey.addEventListener("input", () => {
    const provider = selectedAskProvider();
    keys[provider] = askKey.value.trim();
    chrome.storage.local.set({ [keyFields[provider]]: keys[provider] });
    if (selectedProvider() === provider) keyInput.value = keys[provider];
});

askButton.addEventListener("click", async () => {
    const question = askQuestion.value.trim();
    const apiKey = askKey.value.trim();
    const provider = selectedAskProvider();
    if (!question || !apiKey) {
        askAnswer.textContent = !question ? "Напиши вопрос" : `Вставь ключ ${providerNames[provider]}`;
        (!question ? askQuestion : askKey).focus();
        return;
    }

    askButton.disabled = true;
    askAnswer.textContent = "Смотрю страницу…";
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab) throw new Error("Открой страницу с вопросом");
        const screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 80 });
        askAnswer.textContent = "Ищу ответ…";
        askAnswer.textContent = await askScreenshot(provider, apiKey, question, screenshot, () => {
            askAnswer.textContent = "Сверяю ответ со снимком…";
        });
    } catch (error) {
        console.error(error);
        askAnswer.textContent = error.message || "Не удалось получить ответ";
    } finally {
        askButton.disabled = false;
    }
});

function bindKeyCheck(id, providerInputs, selected, field, withImage) {
    const button = document.getElementById(id + "-check-key");
    const result = document.getElementById(id + "-key-result");
    let generation = 0;
    function reset() {
        generation++;
        button.disabled = false;
        result.textContent = "";
    }
    for (const input of providerInputs) input.addEventListener("change", reset);
    for (const input of [keyInput, askKey]) input.addEventListener("input", reset);
    document.getElementById("refresh-key").addEventListener("click", reset);
    if (!withImage) for (const input of [autoModel, ...modelInputs]) input.addEventListener("change", reset);
    button.onclick = async () => {
        const key = field.value.trim();
        if (!key) { result.textContent = "Сначала введи API-ключ."; field.focus(); return; }
        const current = ++generation;
        button.disabled = true;
        result.textContent = "Проверяю доступ к модели…";
        try {
            const text = await checkProviderKey(selected(), key, withImage ? "fast" : chooseModel([]), withImage);
            if (current === generation) result.textContent = text;
        } catch (error) {
            if (current === generation) result.textContent = "Проверка не прошла. " + error.message;
        } finally {
            if (current === generation) button.disabled = false;
        }
    };
}
bindKeyCheck("test", providers, selectedProvider, keyInput, false);
bindKeyCheck("ask", askProviders, selectedAskProvider, askKey, true);
