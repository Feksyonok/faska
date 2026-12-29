const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const types = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8"};

http.createServer((request, response) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const file = path.resolve(root, "." + decodeURIComponent(pathname));
    if (!["tests", "stable"].some(folder => file.startsWith(path.join(root, folder) + path.sep))) {
        response.writeHead(403).end();
        return;
    }
    const stream = fs.createReadStream(file);
    stream.on("error", () => response.writeHead(404).end());
    response.setHeader("Content-Type", types[path.extname(file)] ?? "application/octet-stream");
    stream.pipe(response);
}).listen(8765, "127.0.0.1", () => console.log("http://127.0.0.1:8765/tests/blackboard.html"));
