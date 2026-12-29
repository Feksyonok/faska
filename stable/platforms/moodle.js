function createMoodleAdapter() {
console.log("Фаска запущена");

// Варианты ответов H5P: выбор одного или нескольких и «верно/неверно»
const ANSWER_SELECTOR = ".h5p-alternative-inner, .h5p-true-false-answer";

// Подписи для программ чтения с экрана — на странице их не видно
const HIDDEN_SELECTOR = ".h5p-hidden-read, .hidden-but-read";

function getText(el) {
    const copy = el.cloneNode(true);
    copy.querySelectorAll(HIDDEN_SELECTOR).forEach(hidden => hidden.remove());
    return copy.textContent.replace(/\s+/g, " ").trim();
}

const BLANK_MARK = "____";

// Предложение с пропуском: нужный отмечен как ____, соседние — как …
function getBlankText(input) {
    const block = input.closest("p, li, td, div");
    const index = Array.from(block.querySelectorAll(".h5p-text-input")).indexOf(input);
    const copy = block.cloneNode(true);
    copy.querySelectorAll("br").forEach(br => br.replaceWith(" ")); // иначе соседние строки слипнутся
    copy.querySelectorAll(".h5p-text-input").forEach((el, i) => {
        // Обёртку меняем целиком: после проверки H5P дописывает в неё правильный ответ
        (el.closest(".h5p-input-wrapper") ?? el).replaceWith(i === index ? BLANK_MARK : "…");
    });
    return getText(copy);
}

// Drag the Words: слова и места для них
const WORD_SELECTOR = "[aria-grabbed]";
const ZONE_SELECTOR = "[aria-dropeffect]";

// Текст задания, где нужное место отмечено как ____, остальные — как …
function getDragText(container, index) {
    const copy = (container.querySelector(".h5p-drag-droppable-words") ?? container).cloneNode(true);
    copy.querySelectorAll("br").forEach(br => br.replaceWith(" "));
    copy.querySelectorAll(".h5p-drag-show-solution-container").forEach(el => el.remove());
    copy.querySelectorAll(ZONE_SELECTOR).forEach((el, i) => {
        (el.closest(".h5p-dropzone") ?? el).replaceWith(i === index ? ` ${BLANK_MARK} ` : " … ");
    });
    return getText(copy);
}

// Mark the Words: слова, которые можно отметить
const MARK_SELECTOR = ".h5p-word-selectable-words [role=option]";

// Текст, где перед каждым словом стоит его номер: [0]My [1]name [2]is
function getNumberedText(container) {
    const copy = container.querySelector(".h5p-word-selectable-words").cloneNode(true);
    copy.querySelectorAll("br").forEach(br => br.replaceWith(" "));
    copy.querySelectorAll("p, div, li").forEach(el => el.after(" "));
    copy.querySelectorAll("[role=option]").forEach((el, i) => el.replaceWith(`[${i}]${getText(el)}`));
    return getText(copy);
}

// Вопросы на странице вместе с элементами: options — варианты ответа, input — поле для пропуска,
// zone — место для слова (group — номер задания, слова в нём общие), words — слова, которые нужно отметить.
// Каждый пропуск считается отдельным вопросом
function findQuestions() {
    return Array.from(document.querySelectorAll(".h5p-question-introduction")).flatMap(el => {
        const container = el.closest(".h5p-question");
        if (container?.matches(".h5p-blanks")) {
            return Array.from(container.querySelectorAll(".h5p-text-input"), input => ({
                question: `${getText(el)}\n${getBlankText(input)}`,
                options: [],
                input,
            }));
        }
        const words = Array.from(container?.querySelectorAll(MARK_SELECTOR) ?? []);
        if (words.length > 0) {
            return [{ question: `${getText(el)}\n${getNumberedText(container)}`, options: [], words }];
        }
        if (container?.matches(".h5p-drag-text")) {
            // Слова перемещаются по странице, поэтому порядок — алфавитный
            const words = Array.from(container.querySelectorAll(WORD_SELECTOR))
                .sort((a, b) => getText(a).localeCompare(getText(b)));
            return Array.from(container.querySelectorAll(ZONE_SELECTOR), (zone, i) => ({
                question: `${getText(el)}\n${getDragText(container, i)}`,
                options: words,
                zone,
                group: Array.from(document.querySelectorAll(".h5p-drag-text")).indexOf(container),
            }));
        }
        return [{ anchor: el, question: getText(el), options: Array.from(container?.querySelectorAll(ANSWER_SELECTOR) ?? []) }];
    }).concat(moodleQuestions());
}

// Только редактируемые поля текущей попытки Moodle Quiz.
function moodleQuestions() {
    const result = [];
    for (const block of document.querySelectorAll("#responseform .que .formulation")) {
        const prompt = block.querySelector(".qtext");
        if (!prompt) continue;
        const controls = Array.from(block.querySelectorAll('.answer input[type="radio"], .answer input[type="checkbox"]'))
            .filter(el => !el.matches(":disabled") && el.value !== "-1");
        if (controls.length) {
            const options = controls.map(el => document.getElementById(el.id + "_label") ?? el.labels[0]
                ?? el.closest(".r0, .r1")?.querySelector('[data-region="answer-label"]'));
            if (options.every(Boolean)) result.push({ question: getText(prompt), options, controls });
            continue;
        }

        const selector = 'select, input[type="text"]';
        const fields = Array.from(block.querySelectorAll(selector));
        fields.forEach((field, index) => {
            if (field.matches(":disabled, [readonly], [multiple]")) return;
            const copy = block.cloneNode(true);
            copy.querySelectorAll(selector).forEach((el, i) => el.replaceWith(i === index ? " ____ " : " … "));
            copy.querySelectorAll(".accesshide, .sr-only, .visually-hidden, .validationerror, script, style").forEach(el => el.remove());
            const question = getText(copy);
            if (field.tagName === "SELECT") {
                const options = Array.from(field.options).filter(o => !o.disabled && o.value && o.value !== "0" && o.value !== "-1");
                if (options.length) result.push({ question, options, dropdown: field });
            } else {
                result.push({ question, options: [], input: field });
            }
        });
    }
    return result;
}

function quizPages() {
    const current = new URL(location.href);
    if (!current.pathname.endsWith("/mod/quiz/attempt.php")) return [];
    const attempt = current.searchParams.get("attempt");
    const pages = new Set([0, Number(current.searchParams.get("page") ?? 0)]);
    const nextPage = Number(document.querySelector('#responseform input[name="nextpage"]')?.value);
    if (Number.isSafeInteger(nextPage) && nextPage >= 0) pages.add(nextPage);
    for (const link of document.querySelectorAll("a[href]")) {
        const url = new URL(link.href);
        const page = Number(url.searchParams.get("page"));
        if (url.origin === current.origin && url.pathname === current.pathname
            && url.searchParams.get("attempt") === attempt
            && url.searchParams.has("page") && Number.isSafeInteger(page) && page >= 0) pages.add(page);
    }
    return [...pages].sort((a, b) => a - b);
}

// Вписывает текст так, чтобы H5P заметил ввод
function fillBlank(input, text) {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("blur"));
}

// Расставляет слова по местам: placements — [{ zone, text }], пустой text — место должно быть пустым.
// H5P умеет это без перетаскивания: клик по слову, затем клик по месту
function placeWords(words, placements) {
    const wordIn = zone => zone.querySelector(WORD_SELECTOR);
    const isDone = ({ zone, text }) => (wordIn(zone) ? getText(wordIn(zone)) : "") === text;

    function placeFreeWord({ zone, text }) {
        const word = words.find(el => !el.closest(ZONE_SELECTOR) && getText(el) === text);
        if (!word) return false;
        if (word.getAttribute("aria-grabbed") !== "true") word.click();
        if (word.getAttribute("aria-grabbed") !== "true") return false; // задание уже проверено и заблокировано
        zone.click(); // прежнее слово само вернётся в список
        return zone.contains(word);
    }

    // Клик по занятому месту открывает окно «вернуть слово?»
    function releaseWord({ zone }) {
        if (!wordIn(zone)) return false;
        zone.click();
        const dialogs = document.querySelectorAll(".h5p-confirmation-dialog-confirm-button");
        dialogs[dialogs.length - 1]?.click();
        return !wordIn(zone);
    }

    // Нужное слово может стоять на чужом месте, поэтому идём кругами, пока что-то меняется
    for (let step = 0; step < placements.length * 3; step++) {
        const pending = placements.filter(item => !isDone(item));
        if (!pending.some(item => item.text && placeFreeWord(item)) && !pending.some(releaseWord)) break;
    }
    return placements.map(isDone);
}

const READING_PATTERN = /\breading\b/i;
const MIN_READING_LENGTH = 200; // меньше — значит, текст на странице подгружается скриптом

// Ищет ссылку на Reading из того же блока: ближайшую перед ссылкой на текущую страницу
function findReadingLink() {
    const urlOf = el => el.href?.split("#")[0];
    const currentUrl = location.href.split("#")[0];
    const items = Array.from(document.querySelectorAll("a[href], [aria-current]"));
    const isCurrent = el => urlOf(el) === currentUrl || (!el.href && el.hasAttribute("aria-current"));
    const isReading = el => el.href && !isCurrent(el) && el.origin === location.origin
        && READING_PATTERN.test(`${el.textContent} ${el.title}`);

    let best = null;
    let lastReading = -1;
    items.forEach((el, i) => {
        if (isReading(el)) lastReading = i;
        // Текущая страница может встречаться и в меню, и в «хлебных крошках» — берём самую близкую пару
        if (isCurrent(el) && lastReading >= 0 && (!best || i - lastReading < best.distance)) {
            best = { link: items[lastReading], distance: i - lastReading };
        }
    });
    if (best) return best.link;

    // Текущей страницы в меню нет: годится, только если Reading один
    const readings = items.filter(isReading);
    return new Set(readings.map(urlOf)).size === 1 ? readings[0] : null;
}

// Достаёт текст из загруженной, но не показанной страницы
function extractText(html) {
    const page = new DOMParser().parseFromString(html, "text/html");
    const root = page.querySelector("main, [role=main], article") ?? page.body;
    root.querySelectorAll("script, style, noscript, template, nav, header, footer, aside").forEach(el => el.remove());
    root.querySelectorAll("p, div, li, tr, br, h1, h2, h3, h4, h5, h6").forEach(el => el.after("\n"));
    return root.textContent.replace(/[^\S\n]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

// Загружает Reading к этому тесту. Возвращает null, если его не удалось найти или прочитать
async function loadReading() {
    const link = findReadingLink();
    if (!link) return null;

    const reading = { title: getText(link), url: link.href };
    try {
        const response = await fetch(link.href, { signal: AbortSignal.timeout(15_000) });
        if (!response.ok) return { ...reading, error: `страница ответила ${response.status}` };

        const text = extractText(await response.text());
        if (text.length < MIN_READING_LENGTH) return { ...reading, error: `на странице почти нет текста: «${text}»` };
        return { ...reading, text };
    } catch (error) {
        return { ...reading, error: String(error) };
    }
}

// Видимый текст этой страницы — запасной контекст, если Reading не нашёлся
function getPageText() {
    const main = document.querySelector("main, article");
    return (main?.innerText || document.body?.innerText || "").trim();
}

// Находит на странице вопрос, который собрали раньше
function findSameQuestion({ index, question, answers }, all = findQuestions()) {
    const matches = item => item?.question === question && item.options.map(getText).join("\n") === answers.join("\n");
    return matches(all[index]) ? all[index] : all.find(matches);
}

const highlighted = new Set();
const hints = [];

function clearHints() {
    for (const el of highlighted) el.removeAttribute("data-faska-highlight");
    highlighted.clear();
    for (const hint of hints) hint.remove();
    hints.length = 0;
}

function showHints(questions) {
    const all = findQuestions();
    const selected = questions.map(() => false);
    for (const [i, item] of questions.entries()) {
        const found = findSameQuestion(item, all);
        if (!found || !item.right.length) continue;
        const field = found.input ?? found.dropdown ?? found.zone;
        const targets = field ? [field] : item.isMark
            ? [found.words?.[item.wordIndex]].filter(Boolean)
            : found.options.filter(option => item.right.includes(getText(option)));
        if (!targets.length) continue;
        for (const target of targets) {
            target.setAttribute("data-faska-highlight", "");
            highlighted.add(target);
        }
        if (field) {
            // CSS выводит текст подсказки, поэтому он не попадёт в текст вопроса.
            const hint = document.createElement("span");
            hint.dataset.faskaHint = item.right[0];
            hint.setAttribute("aria-label", item.right[0]);
            (field.closest(".h5p-input-wrapper, .h5p-dropzone") ?? field).after(hint);
            hints.push(hint);
        }
        selected[i] = true;
    }
    return {shown: selected.filter(Boolean).length, selected};
}

// Отвечает на все вопросы. Возвращает массив: true — получилось, false — нет
function answerAll(questions) {
    const done = questions.map(item => !item.isDrag && !item.isMark && selectAnswers(item));

    // Mark the Words: каждое слово пришло отдельным вопросом, собираем их обратно в одно задание
    for (const index of new Set(questions.filter(item => item.isMark).map(item => item.index))) {
        const marks = questions.map((item, i) => ({ ...item, i })).filter(item => item.isMark && item.index === index);
        const words = findSameQuestion(marks[0])?.words;
        if (!words) continue;

        const wanted = new Set(marks.filter(item => item.select[0]).map(item => item.wordIndex));
        const isSelected = word => word.getAttribute("aria-selected") === "true";
        words.forEach((word, i) => {
            if (isSelected(word) !== wanted.has(i)) word.click(); // повторный клик снимает отметку
        });
        marks.forEach(({ i, wordIndex }) => { done[i] = isSelected(words[wordIndex]) === wanted.has(wordIndex); });
    }

    // Слова в задании общие, поэтому расставляем их сразу по всем местам
    for (const group of new Set(questions.filter(item => item.isDrag).map(item => item.group))) {
        const places = questions
            .map((item, i) => ({ i, text: item.select[0], found: item.isDrag && item.group === group && findSameQuestion(item) }))
            .filter(place => place.found);
        if (places.length === 0) continue;

        const results = placeWords(places[0].found.options, places.map(({ found, text }) => ({ zone: found.zone, text })));
        places.forEach(({ i }, n) => { done[i] = results[n]; });
    }
    return done;
}

// Отмечает варианты из select или вписывает его в пропуск. Возвращает true, если нашёл вопрос на странице
function selectAnswers(item) {
    const { select } = item;
    const found = findSameQuestion(item);
    if (!found) return false;

    if (found.controls || found.dropdown) {
        const wanted = found.options.map(el => select.includes(getText(el)));
        const count = wanted.filter(Boolean).length;
        if (!count || count !== select.length) return false;
        if (found.dropdown) {
            if (count !== 1) return false;
            const option = found.options[wanted.indexOf(true)];
            found.dropdown.selectedIndex = option.index;
            for (const type of ["input", "change"]) found.dropdown.dispatchEvent(new Event(type, { bubbles: true }));
            return option.selected;
        }
        if (found.controls[0].type === "radio" && count !== 1) return false;
        found.controls.forEach((control, i) => {
            if (control.checked !== wanted[i] && (wanted[i] || control.type === "checkbox")) control.click();
        });
        return found.controls.every((control, i) => control.checked === wanted[i]);
    }

    if (found.input) {
        fillBlank(found.input, select[0]);
        return found.input.value === select[0];
    }

    for (const option of found.options) {
        const wanted = select.includes(getText(option));
        const control = option.closest("[role=radio], [role=checkbox]") ?? option;
        const checked = control.getAttribute("aria-checked") === "true";

        if (control.getAttribute("role") === "checkbox") {
            // Повторный клик снимает галочку, поэтому трогаем только то, что нужно изменить
            if (checked !== wanted) control.click();
        } else if (wanted) {
            if (!checked) control.click();
            break; // здесь можно выбрать только один вариант
        }
    }
    return found.options.every(option => {
        const control = option.closest("[role=radio], [role=checkbox]") ?? option;
        const checked = control.getAttribute("aria-checked");
        if (checked === null) return false;
        return (checked === "true") === select.includes(getText(option));
    });
}

return (message, sendResponse) => {
    if (message.action === "snapshot") {
        const all = findQuestions();
        const changes = [];
        const seen = new Set();
        for (const item of message.questions) {
            const found = findSameQuestion(item, all);
            if (!found || seen.has(found)) continue;
            if (found.zone) {
                const group = all.filter(q => q.zone && q.group === found.group);
                group.forEach(q => seen.add(q));
                const readWords = () => group.map(q => {
                    const word = q.zone.querySelector(WORD_SELECTOR);
                    return word ? getText(word) : "";
                });
                const before = readWords();
                changes.push({read: () => JSON.stringify(readWords()), restore() {
                    if (group.every(q => q.zone.isConnected)) placeWords(found.options, group.map((q,i) => ({zone:q.zone,text:before[i]})));
                }});
            } else {
                seen.add(found);
                const field = found.input ?? found.dropdown;
                const nodes = field ? [field] : found.controls ?? found.words ??
                    found.options.map(el => el.closest('[role=radio], [role=checkbox]') ?? el);
                changes.push(fieldSnapshot(nodes));
            }
        }
        return sendResponse(changes);
    }
    if (message.action === "locate") {
        const found = findSameQuestion(message.question);
        return sendResponse(locateQuestionElement(found && (found.input ?? found.dropdown ?? found.zone ?? found.anchor ?? found.words?.[0] ?? found.options[0])));
    }
    if (["collect", "answer", "hints", "clearHints"].includes(message.action)) clearHints();
    if (message.action === "hints") sendResponse(showHints(message.questions));
    if (message.action === "clearHints") sendResponse({ cleared: true });
    if (message.action === "collect") {
        const questions = findQuestions()
            .map(({ question, options, input, zone, group, words, controls, dropdown }, index) => ({
                index,
                choice: dropdown ? "select" : controls?.[0].type,
                question,
                answers: options.map(getText),
                isBlank: Boolean(input),
                isDrag: Boolean(zone),
                isMark: Boolean(words),
                group,
            }));
        if (document.querySelector("#responseform .que")) {
            const context = Array.from(document.querySelectorAll("#responseform .que.description .qtext"), getText).join("\n");
            loadReading().then(reading =>
                sendResponse({ questions, context, reading, url: location.href, pages: quizPages() })
            );
            return true;
        }
        loadReading().then(reading => sendResponse({ questions, reading, context: getPageText(), url: location.href }));
        return true; // ответим позже, когда загрузится Reading
    }
    if (message.action === "answer") {
        sendResponse({ selected: answerAll(message.questions) });
    }
};
}
