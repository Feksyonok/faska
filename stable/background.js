// Клик по иконке расширения открывает боковую панель
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

// Ключи и настройки в storage.local доступны только страницам расширения.
function restrictLocalStorage() {
    chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(console.error);
}
restrictLocalStorage();
chrome.runtime.onInstalled.addListener(restrictLocalStorage);
chrome.runtime.onStartup.addListener(restrictLocalStorage);
