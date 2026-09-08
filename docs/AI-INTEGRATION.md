# AI integration and subscription use

Verified September 8, 2026. This personal local app uses official coding CLIs as bounded text assistants. It does not turn a subscription into a general API key.

## Codex

OpenAI distinguishes ChatGPT subscription authentication from usage-based API-key authentication. The app checks the CLI's login status and allows ChatGPT login only. [Official authentication documentation](https://learn.chatgpt.com/docs/auth).

The adapter calls `codex exec` with the prompt on stdin and JSON event output. It collects the final agent message, applies a four-minute timeout, and supports cancellation. The installed CLI's own help confirmed the flags used, including read-only sandboxing, ephemeral sessions, and ignoring user configuration. A small live subscription check is included separately from routine tests. [Official non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode).

Codex App Server also supports managed ChatGPT authentication and account/rate-limit methods. That richer protocol is a future option; this version does not fabricate a remaining-usage counter from the CLI. [Official App Server documentation](https://learn.chatgpt.com/docs/app-server).

## Claude

Anthropic's June 15 update says proposed Agent SDK billing changes were paused and that Agent SDK, `claude -p`, and third-party app usage still draw from subscription limits. Recheck this policy before extending the adapter. [Official plan/SDK notice](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan).

Claude Code supports programmatic print mode and structured output. The app uses native Claude Code, verifies a Pro/Max subscription login, disables tools and MCP configuration, and permits one turn per task. The adapter must be tested live after Claude is installed and signed in locally; it is not currently certified against an authenticated Claude installation on this machine. [Official programmatic usage](https://code.claude.com/docs/en/headless), [official authentication](https://code.claude.com/docs/en/authentication).

Anthropic documents that API-key environment variables can change authentication and billing. This app removes such overrides from child-process environments and never attempts an API-key fallback. Account-level extra usage settings remain controlled by the user's provider account. [Claude plan usage and billing](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-or-max-plan).

## Application boundaries

- Context consists of project text, scenes, skill progress, and asset metadata. No image, audio, or video bytes are attached to AI tasks in this release.
- Both providers receive the same portable context; choosing one does not fork or discard project data.
- Results remain proposals. Applying a JSON scene plan is a separate user action, with the prior manifest backed up.
- Tasks have a two-job global concurrency limit, cancellation, a timeout, saved results, and interrupted-state recovery. Retrying is an explicit user action.
- No provider or media API key is required. No automatic retry, paid fallback, image/video generation, publishing, or uncontrolled agent loop is implemented.
- Provider credentials remain in each CLI's authentication storage. Only public connection status reaches the browser; stderr and raw credential data are not returned to the client.

The manual prompt exchange is a complete fallback for scripting limitations, missing installations, unavailable quota, or changed provider policies.
