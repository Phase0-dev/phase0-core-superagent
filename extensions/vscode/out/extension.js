"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
/**
 * PhaseZero VS Code extension: connect to local server, send selection to agent.
 */
const vscode = require("vscode");
const DEFAULT_PORT = 38789;
function getPort() {
    return vscode.workspace.getConfiguration("phasezero").get("port") ?? DEFAULT_PORT;
}
function getBaseUrl() {
    return `http://127.0.0.1:${getPort()}`;
}
function activate(context) {
    const disposable = vscode.commands.registerCommand("phasezero.sendSelectionToAgent", async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showWarningMessage("No active editor.");
            return;
        }
        const selection = editor.selection;
        const text = editor.document.getText(selection) || editor.document.getText();
        const languageId = editor.document.languageId;
        const port = getPort();
        try {
            const res = await fetch(`http://127.0.0.1:${port}/api/agent/run`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code: text, language: languageId, prompt: text }),
            });
            const data = (await res.json());
            if (data.error) {
                vscode.window.showErrorMessage(`PhaseZero: ${data.error}`);
                return;
            }
            const output = data.output ?? "(no output)";
            const doc = await vscode.workspace.openTextDocument({
                content: output,
                language: "plaintext",
            });
            await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside });
        }
        catch (e) {
            vscode.window.showErrorMessage(`PhaseZero: could not reach server at 127.0.0.1:${port}. Is \`phasezero start\` running?`);
        }
    });
    context.subscriptions.push(disposable);
}
function deactivate() { }
//# sourceMappingURL=extension.js.map