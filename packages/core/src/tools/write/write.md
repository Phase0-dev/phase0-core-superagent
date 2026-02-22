Create a new file or completely overwrite an existing file with new content.

<usage>
- Parent directories are created automatically if they don't exist
- Use file_edit for surgical changes to existing files
- Use file_write only for new files or complete rewrites
- NEVER use file_write to make small changes to large files — use file_edit instead
</usage>

<when_to_use>
- Creating a new file from scratch
- Completely replacing a file's contents
- Creating configuration files
- Generating boilerplate code
</when_to_use>

<when_not_to_use>
- Making small changes to existing files (use file_edit)
- Updating a few lines in a large file (use file_edit)
- Appending to a file (use file_edit)
</when_not_to_use>

<best_practices>
- Always provide complete file content, not just the changed parts
- Ensure code is valid and compilable
- Include all necessary imports
- Follow the project's existing code style
</best_practices>
