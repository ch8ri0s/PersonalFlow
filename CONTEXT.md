# PersonalFlow CRM

A privacy-focused desktop CRM where all contact and relationship data is stored locally as a graph of entities, relations, and observations.

## Language

### Data layer

**Knowledge Graph**:
The local SQLite store of entities, relations, and observations — the canonical data model for all contact and relationship data.
_Avoid_: database, data store, graph database, backend graph

**Entity**:
A node in the Knowledge Graph representing a single real-world object (Contact, Company, Tag, Email, Phone, Meeting, Note).
_Avoid_: record, node (in the data context), object

**Relation**:
A directed edge in the Knowledge Graph connecting two Entities with a typed link (e.g. `works_at`, `tagged_with`, `has_email`).
_Avoid_: edge (in the data context), link, connection, association

**Observation**:
An immutable, timestamped fact attached to an Entity — the audit trail for how that Entity's properties changed over time.
_Avoid_: event, log entry, history record

**Entity type**:
The classification of an Entity: Contact, Company, Tag, Email, Phone, Meeting, Note, or User.
_Avoid_: node type, record type, category

### Visualization layer

**Graph Mode**:
A full-screen visual view that renders the Knowledge Graph as an interactive Sigma.js canvas. A distinct UI mode from Classic Mode.
_Avoid_: graph view, graph screen, knowledge graph (when referring to the visual)

**Classic Mode**:
The standard CRUD interface for browsing and editing contacts and companies. The default starting mode.
_Avoid_: list view, normal mode, default view

**Seed nodes**:
The initial set of Entities loaded into Graph Mode when it opens, before any user interaction.
_Avoid_: initial nodes, starting nodes, root nodes

**Expand**:
The user action of revealing the immediate neighbors of a node already visible in Graph Mode, fetching them on demand.
_Avoid_: load neighbors, open, unfold

**Filter lens**:
A visual-only mode switch (all relationships / work relationships / tag-linked) that hides and shows edges without modifying the underlying graph data.
_Avoid_: filter, view mode, graph filter

**Node detail overlay**:
The compact floating card that appears when a node is clicked in Graph Mode, showing the Entity's key fields and — for companies — the list of contacts who work there.
_Avoid_: sidebar, detail panel, popup, tooltip

### Extension layer

**Plugin**:
A lifecycle-managed bundle the host loads at boot and unloads at shutdown. The host owns its lifecycle, enable/disable settings, error isolation, and health monitoring. Each Plugin publishes zero or more Data Connectors. Examples: Gmail, LinkedIn, Apple Contacts, Calendar.
_Avoid_: connector (alone), connector plugin, extension, integration, addon

**Plugin Context**:
The injected dependency bag a Plugin receives from the host in `onLoad`. Carries the Knowledge Graph services, the Plugin's scoped settings accessor, and the host capability primitives (OAuth, secure storage, HTTP routing, IPC factory, secure config, Electron shell). A Plugin must not import host services directly — the Plugin Context is the only seam.
_Avoid_: services, plugin dependencies, ElectronConnectorContext (legacy name)

**Data Connector**:
An interface implementation that publishes one external data source to the user: metadata, capabilities, authentication, fetch, contact/interaction extraction. Surfaced to the frontend through the Data Connector Registry as a selectable integration. A Plugin may publish zero or more Data Connectors (Calendar publishes none; Gmail publishes one).
_Avoid_: connector (alone), data source, provider, IConnectorPlugin (different concept)

**External Connector**:
A Data Connector loaded from `<userData>/connectors/` at boot via dynamic import — no Plugin wrapper, no lifecycle hooks, registered directly into the Data Connector Registry. The marketplace path for user-installed integrations.
_Avoid_: external plugin, user plugin, marketplace plugin

## Relationships

- A **Knowledge Graph** contains **Entities** and **Relations**
- A **Relation** connects exactly two **Entities**
- An **Observation** belongs to exactly one **Entity**
- **Graph Mode** renders a subset of the **Knowledge Graph** as a visual canvas
- **Seed nodes** are the starting **Entities** in **Graph Mode** before **Expand** is used
- A **Filter lens** hides **Relations** visually but never removes them from the **Knowledge Graph**
- A **Plugin** receives a **Plugin Context** in `onLoad` and may publish zero or more **Data Connectors**
- A **Data Connector** is registered into the Data Connector Registry either by a **Plugin** during `onLoad` or as an **External Connector** at host boot
- An **External Connector** has no **Plugin** wrapper — the host loads it directly from `<userData>/connectors/`

## Example dialogue

> **Dev:** "When a user clicks a company node in **Graph Mode**, should we query the **Knowledge Graph** for contacts?"
> **Domain expert:** "Yes — the **Node detail overlay** fetches `works_at` **Relations** from the **Knowledge Graph** to list the contacts who work there. That's separate from the **Expand** action, which reveals neighboring nodes on the canvas."

## Flagged ambiguities

- "graph" alone is ambiguous — it could mean the **Knowledge Graph** (data) or **Graph Mode** (visualization). Use the full term.
- "node" is used in both the Sigma.js canvas (visual node) and the Knowledge Graph data model (an **Entity**). Prefer **Entity** for data, and "node" only when discussing the canvas.
- "filter" could mean a **Filter lens** (visual-only) or a query filter on the **Knowledge Graph** (data operation). Distinguish explicitly.
- "connector" alone is ambiguous — historically used for both the lifecycle bundle and the data-source interface. Always say **Plugin** for the lifecycle bundle and **Data Connector** for the data-source interface.
- "plugin" inside this codebase always means a connector plugin (Gmail/LinkedIn/Apple/Calendar). Editor plugins, UI plugins, or third-party JS plugins do not exist in PersonalFLOW.
