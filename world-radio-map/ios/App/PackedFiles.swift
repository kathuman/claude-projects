import WebKit

/// Answers radio://app/… with the page's files from the app itself. Everything else comes from the network.
final class PackedFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "radio", home = URL(string: "radio://app/")!
    private let root = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true).standardizedFileURL
    private let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "json": "application/json"]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!
        let file = root.appendingPathComponent(url.path == "/" || url.path.isEmpty ? "index.html" : url.path).standardizedFileURL
        guard url.host == "app", file.path.hasPrefix(root.path + "/"), let type = types[file.pathExtension], let data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist)); return
        }
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
            headerFields: ["Content-Type": type + "; charset=utf-8", "Content-Length": String(data.count)])!)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
