export function setGithubRepo(config, repoUrl) {
    return { ...config, githubRepo: repoUrl.trim() };
}
export function getGithubRepo(config) {
    return config.githubRepo ?? "";
}
//# sourceMappingURL=link-repo.js.map