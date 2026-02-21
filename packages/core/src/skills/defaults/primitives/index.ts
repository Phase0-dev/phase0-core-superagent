import { ReadFileSkill } from "./read.js";
import { WriteFileSkill } from "./write.js";
import { EditFileSkill } from "./edit.js";
import { BashExecSkill } from "./bash.js";
import { FileGrepSkill } from "./grep.js";
import { FileGlobSkill } from "./glob.js";
import { TodoWriteSkill } from "./todo.js";

// Export instantiated skills as descriptors
export const primitiveTools = [
    new ReadFileSkill().toDescriptor(),
    new WriteFileSkill().toDescriptor(),
    new EditFileSkill().toDescriptor(),
    new BashExecSkill().toDescriptor(),
    new FileGrepSkill().toDescriptor(),
    new FileGlobSkill().toDescriptor(),
    new TodoWriteSkill().toDescriptor(),
];
