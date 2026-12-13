# Privacy Policy

Effective 13 December 2026

## Who operates Spaces

Spaces is operated by **Michael Imas, an individual, Tel Aviv, Israel**. We are responsible for deciding how personal data is used to run Spaces. This policy covers the [Spaces website](https://spacesmem.com), the hosted Spaces MCP server, and your Spaces account.

For privacy questions, support, or a request about your personal data, email [support@stardust.builders](mailto:support@stardust.builders).

Postal address: Michael Imas, Nachmani 53, Tel Aviv 6777627, Israel.

## What we collect

**Account information.** When you sign in using WorkOS AuthKit, we process your name if provided, your email address, your WorkOS user ID, and information about your sign-in method. We use this information to recognize your account across the website and the AI apps you connect.

**Signup waitlist.** If we limit new signups and you sign in while Spaces is full, we record your WorkOS user ID, your email if available, when you signed in, and whether you came from the website or an AI app. We use this information to manage access and may contact you when a spot opens up.

**Content you save.** Spaces stores the notes, topics, profile, skills, and other documents that you or your authorized AI apps save. We also keep revisions and history so you can review earlier versions and see which app made a change. Connected apps send us the input needed for the tools they call, such as a search query or a note to save. Spaces receives content that you or an authorized app sends to it. Your conversations remain with the AI app unless you or the app send information from them to Spaces.

**Connections.** We record which AI app or client connects, its OAuth client ID when available, and the client name and version it reports. If you use a Spaces access key, we record its label, status, and use. This information helps you recognize connections and see which app used a tool.

**Usage and security records.** We log timestamps, tool names, success or error status, and latency, along with account and client identifiers where available. Tool request bodies are hashed. The tool logs retain the hash and byte length instead of the body, plus response metadata such as a result count, a document reference, or an error code. Earlier beta logs may contain individual tool arguments, such as search text. We also use IP addresses for rate limiting. Our hosting and authentication providers may process technical information such as IP addresses and browser details to deliver and protect the service.

**Essential cookies.** We use cookies solely for sign-in and session management. A temporary cookie protects the sign-in handoff. If your invite is still needed, a temporary cookie lets you finish activating after sign-in. A session cookie keeps you signed in to the web app. Signing out clears your signed-in session. Spaces does not use analytics cookies, advertising cookies, or tracking pixels.

**Support and payments.** If you contact us, we use the email address and information you send to answer you. Spaces is free during early access. We collect no payments or billing details. We will update this policy and the Terms of Service and notify users before introducing a paid plan.

## How we use personal data

We use personal data to run your account and space, save and retrieve content, and allow the AI apps you choose to read or write in your space. We also use data to prevent abuse, troubleshoot errors, improve the quality and reliability of Spaces, answer support requests, and meet legal obligations.

Where the GDPR applies, we process account and content data as needed to provide the service you request. We rely on our legitimate interests to keep the service secure and reliable and to respond to support requests, where those interests are consistent with your rights. We also process data when a legal obligation requires it.

We do not sell personal data, use it for ads, or train AI models on your content. The AI apps you connect process content they receive under their own policies.

## Who receives personal data

We use these providers to operate Spaces.

- **Vercel** hosts the web app and MCP server in the United States and processes requests as it delivers the service.
- **Neon** hosts the Postgres database that stores accounts, saved content, revisions, and service records.
- **WorkOS** provides AuthKit for authentication and OAuth, including the sign-in flow used when an AI app connects.
- **Vercel AI Gateway** and the AI model providers it routes to (currently an open-weight GLM model for organizing and OpenAI for search) power automatic organizing and semantic search. See "Automatic organizing" and "Semantic search" below.

If you authorize an AI app such as Claude, ChatGPT, Grok, or Cursor, the app receives the content it requests within the access you grant. For example, when an app searches your space for a project, it can receive text from matching notes. Its own terms and privacy policy govern any copies or use on its side. Disconnecting the app ends its future use of the connection. To manage copies it already received, use that provider's controls.

**Automatic organizing.** Spaces files and summarizes your notes for you in the background. To do this, it sends the text of recently saved notes and of your profile, along with your topic names and summaries, to an AI model through Vercel AI Gateway. We only allow providers that keep no copy of the request after answering it and don't train models on it, and we require this on every request. If no such provider is available, the request fails and your notes stay where they are. The model's results are saved in your space as summaries, topic changes, and "outdated" marks, and each change appears in the note's history.

**Semantic search.** So that search can find notes by meaning, not only by exact words, Spaces sends the text of your notes and of search requests to an embedding model (currently OpenAI's text-embedding-3-small) through Vercel AI Gateway. These requests carry the same zero-retention requirement: if no provider can honor it, the request fails and search falls back to matching words. The numeric vectors that come back are stored with your notes and deleted with them.

We may disclose information if the law requires it or if disclosure is necessary to protect rights, safety, or the security of the service.

## International transfers and security

Spaces is operated from Israel. Our providers may process data in the United States and other countries where they operate. Where the law requires safeguards for international transfers, we use applicable safeguards, such as approved contractual clauses. The locations and transfer practices of connected AI apps are described in their own policies.

We use TLS to protect connections in transit, OAuth for sign-in and app authorization, and separate credentials for connected apps. Our hosting and database providers use encryption at rest. We limit access to data needed to operate and support Spaces. If a breach affects your personal data, we will notify you and the relevant authority as required by law.

## How long we keep data

We keep content and its revision history until you delete the relevant content or your account. Editing a note can keep a previous version in its history. Archiving keeps the item in your space while taking it out of the active view.

Our account deletion window is 30 days from your request. We delete the account and its associated data from active systems within that window. Residual copies may remain in backups for up to 30 more days. Our retention period for tool usage logs is 90 days, with earlier removal of account-linked logs when the account is deleted. We keep support correspondence as needed to respond and follow up. We may retain specific records for longer when required by law or needed to resolve an active dispute.

## Your controls and rights

You can view, edit, and archive notes in the web app. To remove content and its saved history, use the available permanent delete controls or contact us for help. Download a Markdown export in **Settings → Export**, or request it from the authenticated MCP service at `GET /export`. Export before deleting your account if you want a copy.

To disconnect an OAuth app, remove Spaces in that app's connection settings. To stop an app using a Spaces access key, revoke the key in **Settings → Access keys**. You can delete your account from **Settings → Account** or email [support@stardust.builders](mailto:support@stardust.builders) to request deletion.

Depending on the law that applies, including the Israeli Privacy Protection Law and the EU General Data Protection Regulation (GDPR), you may have rights to access, correct, or delete personal data, receive a portable copy, or object to or restrict certain processing. Email us from the address associated with your account if you can. We may verify your identity before acting on your request. You can also complain to the [Israeli Privacy Protection Authority](https://www.gov.il/en/departments/the_privacy_protection_authority/govil-landing-page) or your local data protection authority.

## Sensitive data and children

Spaces is not designed for sensitive data such as health, financial account numbers, government IDs, passwords or other special-category data. Please don't save it. This also applies to information about other people and to anything you ask a connected app to save.

Spaces is for people aged 16 or older. If you believe a child under 16 has provided personal data to Spaces, email us so we can investigate and remove it.

## Changes to this policy

We will post updates here with their effective date. For material changes, we will notify users by email or in the product before the changes take effect. For privacy questions or help using your controls, email [support@stardust.builders](mailto:support@stardust.builders).
