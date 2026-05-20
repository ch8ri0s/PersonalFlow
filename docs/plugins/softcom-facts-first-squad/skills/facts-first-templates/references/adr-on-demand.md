# ADR-NNNN — <Decision title>

> Architecture Decision Record. Written **on-demand** — only when a
> decision is non-obvious and a future engineer would benefit from knowing
> *why*. Not written for every choice.

- **Status:** Proposed | Accepted | Superseded by ADR-XXXX
- **Date:** <YYYY-MM-DD>
- **Squad:** <squad name>
- **Slice:** <slice name, if applicable>
- **Authors:** <name(s)>

---

## Context

*What is the situation that requires a decision? Constraints, forces,
non-negotiables.*

<e.g. "We need to publish certificate-issuance events for downstream
consumption by the cantonal audit system. We are already running on
Azure, the audit team uses Kafka, and our delivery deadline is the
end of Q3.">

## Decision

*One paragraph. Active voice. What did we decide?*

<e.g. "We will publish certificate-issuance events to Azure Event Hubs
with the Kafka protocol surface. The audit team consumes them via a
managed Kafka connector.">

## Alternatives considered

| Option                | Pros                              | Cons                                       |
| --------------------- | --------------------------------- | ------------------------------------------ |
| **Chosen:** <option>  | <pros>                            | <cons>                                     |
| Alternative A         | <pros>                            | <cons>                                     |
| Alternative B         | <pros>                            | <cons>                                     |
| Do nothing            | <pros>                            | <cons — why this is not acceptable>        |

## Consequences

*What becomes true once this decision is in effect? Positive and negative.*

- **Positive:** <e.g. "Audit team consumes without a custom client.">
- **Positive:** <e.g. "Bounded latency p95 < 200ms via managed service.">
- **Negative:** <e.g. "We are locked to Azure for this boundary.">
- **Negative:** <e.g. "Costs ~CHF 400/month at projected volume.">

## Facts that enforce this decision

*Facts-First addition: every ADR names the verifiable checks that keep
the decision honest. Without these, the ADR is just commentary.*

- **Contract test:** event schema validation in CI.
- **Performance budget:** p95 publish latency < 200 ms — gate in CI.
- **Cost guardrail:** monthly cost alert at CHF 600.
- **Coupling check:** lint rule forbids direct AMQP / SNS publish from this service.

## Reconsider when

*Trigger conditions that should re-open this decision.*

- <e.g. "We hit > 5,000 events/sec sustained.">
- <e.g. "We migrate the platform off Azure.">
- <e.g. "Azure Event Hubs pricing changes by > 30%.">

---

> *ADRs live in `docs/adr/`. Numbering is monotonic. Once accepted, an
> ADR is immutable — supersede via a new ADR that links the old one.*
