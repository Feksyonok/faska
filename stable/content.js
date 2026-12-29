function locateQuestionElement(element) {
    if (!element) return {found: false};
    element.scrollIntoView({block: "center", inline: "nearest"});
    element.setAttribute("data-faska-located", "");
    setTimeout(() => element.removeAttribute("data-faska-located"), 2500);
    return {found: true};
}

// Снимки существуют только в документе, элементы которого меняет расширение.
let lastFill = null;

function fieldSnapshot(elements) {
    if (!elements?.length) return null;
    const nodes = [...new Set(elements)];
    function read(el) {
        if (el.matches('input[type=radio], input[type=checkbox]')) return el.checked;
        if (el.matches('select')) return el.selectedIndex;
        if (el.matches('textarea, input')) return el.value;
        if (el.isContentEditable) return el.innerHTML;
        return el.getAttribute('aria-checked') ?? el.getAttribute('aria-selected');
    }
    const before = nodes.map(read);
    const children = nodes.map(el => el.isContentEditable ? [...el.childNodes] : null);
    return {
        read: () => JSON.stringify(nodes.map(read)),
        restore() {
            if (nodes.some(el => !el.isConnected)) return;
            nodes.forEach((el, i) => {
                if (read(el) === before[i]) return;
                if (el.matches('input[type=radio], input[type=checkbox]')) {
                    if (before[i] || el.type === 'checkbox') el.click();
                    else el.checked = false;
                } else if (el.matches('select')) el.selectedIndex = before[i];
                else if (el.matches('textarea, input')) el.value = before[i];
                else if (el.isContentEditable) el.replaceChildren(...children[i]);
                else { el.click(); return; }
                el.dispatchEvent(new Event('input', {bubbles:true}));
                el.dispatchEvent(new Event('change', {bubbles:true}));
            });
        }
    };
}

function undoFill(id) {
    if (!lastFill || lastFill.id !== id) return {restored:0, skipped:1};
    let restored = 0, skipped = 0;
    for (const change of lastFill.changes.reverse()) {
        try {
            if (change.snapshot.read() === change.after) change.snapshot.restore();
            if (change.snapshot.read() === change.before) restored++;
            else skipped++;
        } catch { skipped++; }
    }
    lastFill = null;
    return {restored, skipped};
}

const adapters = new Map();
const adapterFactories = { moodle: createMoodleAdapter, blackboard: createBlackboardAdapter, ios: createIosAdapter, onec: createOneCLearningAdapter };
chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message.action === "identifyPlatform") {
        const moodle = document.body?.classList.contains("path-mod-quiz") ||
            document.querySelector('meta[name="keywords"][content*="moodle" i], #responseform .que, link[href*="/theme/styles.php"]');
        const blackboard = document.querySelector('script[src*="/webapps/blackboard/"], link[href*="/themes/as_"], form[action*="/webapps/login/"], meta[name="generator"][content*="Blackboard" i], bb-assessment, bb-base-layout') ||
            /^Blackboard Learn(?:\s*[-|–].*)?$/i.test(document.title.trim());
        respond(moodle ? "moodle" : blackboard ? "blackboard" : isOneCLearningPage() ? "onec" : null);
        return;
    }
    if (message.action === "undoStatus") return respond({available:lastFill?.id === message.fillId});
    if (message.action === "undoFill") return respond(undoFill(message.fillId));
    const platform = message.platform;
    if (!Object.hasOwn(adapterFactories, platform)) return;
    if (!adapters.has(platform)) adapters.set(platform, adapterFactories[platform]());
    const handle = adapters.get(platform);
    if (message.action === "answer" && message.fillId) {
        const snapshots = handle({...message, action:"snapshot"}, value => value);
        const changes = snapshots.filter(Boolean).map(snapshot => ({snapshot, before:snapshot.read()}));
        return handle(message, result => {
            const changed = changes.filter(entry => {
                entry.after = entry.snapshot.read();
                return entry.before !== entry.after;
            });
            if (changed.length) {
                if (lastFill?.id !== message.fillId) lastFill = {id:message.fillId, changes:[]};
                lastFill.changes.push(...changed);
            }
            respond({...result, undoAvailable:lastFill?.id === message.fillId});
        });
    }
    return handle(message, respond);
});
