"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
/**
 * PhaseZero VS Code extension: connect to local server, send selection to agent.
 */
const vscode = __importStar(require("vscode"));
const DEFAULT_PORT = 38789;
function getPort() {
    return vscode.workspace.getConfiguration("phasezero").get("port") ?? DEFAULT_PORT;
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