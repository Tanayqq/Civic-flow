# Nebius Token Factory & NVIDIA Developer Feedback Log

> Project: **CivicFlow India (Bengaluru Pilot)**  
> Event: **Nebius x NVIDIA Global AI Hackathon (Devpost)** — Track: *Best Apps and Agents*  
> Document purpose: Real-time developer notes, latency observations, model accuracy findings, and developer experience (DX) feedback regarding Nebius Token Factory and NVIDIA Nemotron models.

---

## 1. Environment & Setup Notes
- **API Protocol**: Using OpenAI-compatible REST API endpoints exposed via Nebius Token Factory (`https://api.tokenfactory.nebius.com/v1` or standard Nebius endpoint).
- **Models Targeted**:
  - `nvidia/nemotron-mini-4b-instruct` (or similar compact Nemotron model) for low-latency issue classification and severity grading.
  - `nvidia/llama-3.1-nemotron-70b-instruct` (or Nemotron 70B) for high-fidelity civic complaint drafting in English and regional Indian languages (Kannada & Hindi).
- **Integration Layer**: Modularized in `/backend/src/ai/` (`AiProvider` interface with `NebiusNemotronProvider` and offline mock fallback for CI).

---

## 2. Developer Experience (DX) & Tooling Feedback

| Date | Component / Tool | Observations & Feedback | Action / Resolution |
|---|---|---|---|
| 2026-09-30 | Nebius Token Factory (Endpoint Configuration) | Clean OpenAI-compatible client interface allows seamless integration with standard OpenAI SDK without custom client libraries. | Configured `AI_BASE_URL` and `AI_API_KEY` via Zod-validated environment variables, allowing zero-code provider swaps. |
| 2026-09-30 | NVIDIA Nemotron (Structured JSON Output & Reasoning Tags) | Modern reasoning-capable models may emit internal thought chains (`<think>...</think>`) and markdown fences before JSON payloads. | Implemented `cleanModelOutput()` regex parser to strip thought blocks and isolate valid JSON before schema validation. |
| 2026-09-30 | Multilingual Drafting (English + Kannada / Hindi) | Civic grievance terminology requires culturally accurate phrasing for official municipal platforms like Sahaaya 2.0. Nemotron provides strong semantic comprehension of Indian civic contexts. | Configured bilingual output template generating both English official summary and Kannada citizen confirmation. |
| 2026-09-30 | Diagnostic Tooling (`npm run ai:check`) | Rapid verification of endpoint availability and model inventory is critical before submitting to prevent runtime crashes during judging. | Built standalone diagnostic script verifying model discovery, classification latency, and bilingual drafting in seconds. |

---

## 3. Performance & Latency Observations
- *Baseline Latency (Mini model classification)*: Measured during development testing.
- *Drafting Latency (70B model)*: Logged per complaint generation cycle.
- *Reliability & Uptime*: Monitored across intake requests.

*(Updated continuously throughout the hackathon build period)*
