# Privacy Policy

> **Draft — needs lawyer review before paid launch.**

Last updated: 18 November 2026

## 1. Who we are

Spaces is a hosted service that lets you and your AI agents keep a shared Markdown context (a profile, topics, logs, and artifacts).

Spaces is operated by **[PLACEHOLDER: legal entity name]** (“we,” “us,” “our”), based in Israel. Until a company is formed, Spaces is operated by Michael Imas, an individual in Israel.

- Address: **[PLACEHOLDER: postal address]**
- Contact (privacy and support): **[PLACEHOLDER: contact email]**
- Website: **[PLACEHOLDER: website URL]**

We are the data controller for personal data processed to operate Spaces. The providers listed in section 5 process data on our instructions.

## 2. Scope

This policy explains what personal data we collect, why we use it, who we share it with, how long we keep it, and what controls and rights you have. It applies to the Spaces website, the Spaces MCP server, and related accounts.

It does not apply to third-party AI platforms you connect (for example ChatGPT, Claude, Grok, or Cursor). Those providers process data under their own terms and privacy policies when your agents read from or write to Spaces.

## 3. The data we collect

We collect only what we need to run the service.

### Account and identity

When you sign in through WorkOS AuthKit, we receive information from the authentication provider, which typically includes your email address, name (if provided), and a unique user identifier. We use this to create and recognize your account.

### User Content

You and the AI agents you authorize may save Markdown content in your space, including a profile, topics, logs, artifacts, and skills. This can include personal information you choose to store, and may include information about other people if you or your agents add it.

We do not automatically scrape or store your conversations with AI platforms. We store only what you or your authorized agents send to Spaces (for example, by calling our tools or writing in the web app).

### Sensitive information, including health

Spaces is a general-purpose context store. You may choose to store sensitive information, including health or family medical details. You control what is stored.

- This is optional. You can use Spaces without storing health or other special-category data.
- If you choose to store health information or other special-category data under applicable law, you explicitly consent to our processing of that data solely to store it for you and return it to you and your authorized agents, as described in this policy.
- We are not a healthcare provider, we are not a HIPAA “covered entity” or “business associate,” and we make no HIPAA compliance claims. Spaces is not a medical record, and it is not for clinical, diagnostic, or emergency use.
- Do not use Spaces to process protected health information (PHI) on behalf of a US HIPAA covered entity, or to store payment card data, government identifiers (such as national ID or passport numbers), or access credentials (passwords, API keys, MFA codes).

### Tool-call metadata (not content)

For each tool call and similar request, we log: the time, your account, the agent or client name and version when available, the tool or endpoint name, whether it succeeded, and latency. We do not put the content of your notes, prompts, or tool arguments and responses in these logs. Request and response bodies may be hashed for debugging, without storing the bodies themselves.

This metadata is used to operate, secure, and debug the service, and to understand whether the product is working. We do not use it for advertising or behavioral profiling.

### Technical and security data

Our hosting and authentication providers may automatically process IP addresses, device and browser information, security and access logs, and similar technical data to deliver, secure, and troubleshoot the service. We do not use advertising cookies or third-party advertising analytics.

### Messages you send us

If you email or otherwise contact us, we process the content of that message and your contact details so we can respond.

### Payment data (not collected during the beta)

The service is free during the beta. If paid plans begin, a billing provider (to be chosen later: **[PLACEHOLDER: billing provider]**) may process payment details. We do not intend to store full payment card numbers ourselves.

## 4. How we use data and our legal bases

We process personal data only for the purposes below.

| Purpose | Examples | Legal basis (GDPR / UK GDPR) |
| --- | --- | --- |
| Account and authentication | Sign-in, account creation, session management | Contract (to provide the service you request) |
| Providing the service | Storing, retrieving, searching, exporting, and deleting your User Content; connecting your authorized agents via MCP | Contract |
| Special-category data you choose to store (including health) | Storing and returning that content to you and your agents | Explicit consent (you may withdraw it by deleting the content or your account) |
| Security and abuse prevention | Authentication, access control, investigating misuse | Legitimate interests; legal obligation where applicable |
| Tool-call metadata | Reliability, debugging, securing the service | Legitimate interests (running a stable, secure service) |
| Support | Answering your questions | Contract or legitimate interests |
| Legal compliance | Responding to lawful requests, keeping records we must keep | Legal obligation |
| Future billing | Charging for a paid plan, if you subscribe | Contract |

We do not:

- sell your personal data, or share it for cross-context behavioral advertising
- use your User Content to train machine-learning models
- run AI models on your content on our side (your own AI agents, on third-party platforms, may process content when you ask them to use Spaces)
- use your data for advertising

Our legitimate interests are to operate, secure, and debug Spaces, and to communicate with you about the service. You may object to processing based on legitimate interests as described in section 9.

## 5. Who we share data with

We share personal data only as follows.

### Subprocessors who help us run Spaces

These providers process data on our instructions to host and authenticate the service:

| Provider | Role | Typical location | Privacy policy |
| --- | --- | --- | --- |
| Vercel Inc. | Application hosting and delivery | United States (we may later move or add EU regions) | [vercel.com/legal/privacy-policy](https://vercel.com/legal/privacy-policy) |
| Neon, Inc. | Postgres database hosting | United States (we may later move or add EU regions) | [neon.tech/privacy-policy](https://neon.tech/privacy-policy) |
| WorkOS, Inc. | Sign-in and OAuth (AuthKit) | United States | [workos.com/legal/privacy](https://workos.com/legal/privacy) |

### Your AI agents and their platforms

When you connect an AI client (such as ChatGPT, Claude, Grok, or Cursor) to Spaces, that client can read and write User Content in your space. That is sharing at your direction. We do not control those platforms.

### Legal and safety

We may disclose data if required by law, or if we reasonably believe it is necessary to protect rights, safety, or the security of the service.

### Business changes

If we later form a company, or transfer the Service, data may transfer to the successor as part of that change, under this policy or a successor policy with at least equivalent protection.

## 6. International transfers

You are dealing with an operator based in Israel. User Content and account data are currently hosted in the United States (Vercel and Neon). WorkOS, our authentication provider, is also US-based. We may move hosting to the European Union in the future.

When we transfer personal data from the EEA, UK, or Switzerland to a country that is not covered by an adequacy decision, we rely on appropriate safeguards, typically the European Commission’s Standard Contractual Clauses (and UK equivalents) as implemented by our providers, and on Israel’s status where an adequacy decision applies.

## 7. Retention

- **User Content:** kept until you delete the entry, topic, or your account, or ask us to delete it.
- **Account and identity data:** kept for as long as your account is open. After you close your account or we delete it, we delete or irreversibly anonymize this data within 30 days, except as noted below.
- **Tool-call metadata:** kept for up to 12 months, and deleted sooner if you delete your account (within the 30-day account-deletion window).
- **Support emails:** kept as long as needed to handle your request, then for a limited period if we must keep a record.
- **Legal holds:** we may retain specific data longer if we are legally required to, or if we need it to resolve a dispute or enforce our terms.
- **Backups:** during the beta, separate backups may be limited or unavailable. If we introduce backups, residual copies may remain for up to 30 days after deletion, and then are removed.

## 8. Security

We use reasonable technical and organizational measures to protect personal data, including HTTPS in transit, access controls, and storage with our hosting providers. Tool-call logs are designed not to include User Content.

No method of transmission or storage is completely secure, and the service is in beta. You should not treat Spaces as a vault for secrets, payment card data, or government identifiers.

If we become aware of a data breach that affects your personal data, we will notify you and, where required, the relevant authority, in accordance with applicable law.

## 9. Your rights and controls

Depending on where you live (including the EEA, UK, Switzerland, and Israel), you may have some or all of the following rights:

- access your personal data
- correct inaccurate data
- delete data (including individual entries, topics, or your whole account)
- export your User Content (we provide a Markdown export)
- restrict or object to certain processing (including processing based on legitimate interests)
- withdraw consent, where we rely on consent (this does not affect processing already carried out; you can withdraw by deleting the relevant content or your account)
- data portability
- lodge a complaint with a supervisory authority

To exercise these rights, use the in-product export and deletion tools where available, or email **[PLACEHOLDER: contact email]**. We may need to verify your identity.

In Israel, you may contact the Privacy Protection Authority. In the EEA, you may contact your local data protection authority. In the UK, you may contact the Information Commissioner’s Office.

### Controls we offer

- connect or disconnect AI clients
- read, edit, and delete entries and topics
- export your space as Markdown
- delete your account

Tool-call metadata is part of operating a secure service and cannot be turned off while your account is open. It is deleted when your account is deleted, as described above. We do not use it for ads or profiling.

We do not use automated decision-making that produces legal or similarly significant effects.

## 10. Cookies

We use only cookies and similar technologies that are necessary to sign you in and run the site (for example, session and authentication cookies set in connection with WorkOS AuthKit). We do not use advertising cookies or cross-site tracking for ads.

## 11. Children

Spaces is not directed at children and is not intended for anyone under 16. We do not knowingly collect personal data from anyone under 16. If we learn that we have, we will delete it. If you believe a child under 16 has created an account, contact us.

## 12. Beta

Spaces is in beta. Features, hosting locations, and this policy may change. We work to protect data, but you should keep your own export of anything important.

## 13. Changes

We may update this policy from time to time. We will post the updated version with a new “Last updated” date, and, if changes are material, we will also give you reasonable notice (for example by email or a notice in the product). Continued use after the effective date means the updated policy applies.

## 14. Contact

Questions about privacy, or requests to exercise your rights: **[PLACEHOLDER: contact email]**

**[PLACEHOLDER: legal entity name]**  
**[PLACEHOLDER: postal address]**  
Israel
