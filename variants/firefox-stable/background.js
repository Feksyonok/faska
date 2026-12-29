// Открываем боковую панель по нажатию значка расширения.
chrome.action.onClicked.addListener(() => chrome.sidebarAction.open().catch(console.error));
