# model 404 client architecture

## Boundaries

The renderer calls narrow APIs exposed by the Electron preload. Components do not own gRPC clients or persisted collections. IPC handlers translate requests; main-process services own transport, filesystem and persistence.

Shared policies contain plain data and functions only. Server defaults and numeric bounds are in `src/shared/constants/serverConfig.ts`; search field definitions are in `src/shared/constants/searchItems.ts`. Lucide icons live in the renderer. IPC channel names and bridge payload shapes are shared by preload and handlers.

Main-process `grpcConnection` helpers share channel options and API-key metadata between search and records. `SearchConnection` owns gRPC clients, readiness and reconnection. Search sessions own active streams and their cancellation. `RecordsTransport` opens a connection per records operation and tracks active calls through shutdown. `recordsGrpc.ts` derives unary request and response types from the generated client. `GrpcRecordsRepository` orchestrates operations, `recordsProtocol` validates and maps responses, `recordsErrors` translates failures, and `recordsUpload` and `recordsDownload` manage their respective streams. `recordsTransferPolicy` names the file, batch, chunk and timeout limits used by validation and streaming.

`RecordsService` checks capabilities and delegates to a `RecordsRepository`. `recordsPayload` validates list requests and identifiers, and selects public record and attachment metadata. `recordsLocalFiles` owns the native upload picker. The common `files/saveDownload` adapter writes attachment downloads and search exports to a temporary file before renaming it. It cleans up the stream and file handle while preserving the original failure. Paths and streams stay in main. Main and renderer share `normalizeRecordsCapabilities` to enforce the same strict boolean contract. Renderer file selection commits its path and contents together only after a successful read.

The preload is built as a CommonJS bundle using the existing Vite dependency. Electron loads `build/main/preload.cjs` with context isolation and sandboxing enabled. Build the preload before launching Electron. The package scripts do this automatically.

`src/shared/ipc/desktop.ts` derives request signatures from IPC channel constants and defines the public `Window` APIs. The preload adapter keeps the generic transport private and returns unsubscribe functions for events. When adding a channel, update its contract, bridge, handler and the compile-time examples in `tests/types`. Main-process validation still applies to every untrusted request.

`src/main/ipc/handlers.ts` maps each request to an Electron invoke event, its argument tuple and its synchronous or asynchronous reply. Each handler registers a complete group. Search cancellation uses a separate event listener. The handlers are TypeScript modules. The main build preserves their ESM directory structure under `build/main`.

## State and workflows

All Pinia stores live in `src/renderer/stores` and use TypeScript. Notes, tasks and history reuse the public desktop item types. Their services adapt persistence calls and the stores expose read-only collections. Collection actions use a pending counter and `finally` to keep loading accurate during concurrent operations and errors. The records page keeps its request state in `useRecordsTable`, with lifecycle and concurrency rules in the testable `recordsWorkflow`.

Search UI tabs use numeric IDs. Batch and report services can also open string-named sessions. The renderer uses `clients.get(id)` and `isSearching.has(id)` to keep numeric and string IDs distinct. Search field names come from the generated request type with transport flags and the limit excluded. `tests/types/pinia.test.ts` checks the public store actions, including unsupported fields, formats and ID types.

All Vue components, layouts, route views and composables use TypeScript. The client type check includes all Vue files under `src/renderer`. The renderer `RecordsService` implements `RecordsGateway` and converts IPC results to the table model. The model allows legacy cell values and unknown attachment sizes. The IPC contract retains the generated column schema and string field values.

`Records.vue` connects the toolbar, table, pagination and dialogs. `useRecordDetails` observes the viewport and the expanded row. Replacing that row can trigger another attachment lookup. Changing the page, page size, query, sort or filters collapses the details.

`recordsWorkflow` composes a list workflow, attachment actions and record CRUD actions. The list workflow owns request versions, debounce and pagination. All actions share `recordsOperationContext` for page lifetime and row/file locks, so editing and attachment transfers cannot independently modify the same row. The editor and both delete confirmations share a single dialog guard. Reopening an action preserves the pending draft or confirmation target. Disposal invalidates every action, and confirmed CRUD mutations invalidate older list replies before refreshing.

Search sessions are owned by a renderer and tab. Pending connections are registered before awaiting readiness and are invalidated when cancelled, replaced, reset or destroyed. gRPC streams finalize once, release their active call and preserve the original failure when cleanup also fails.

`SearchClientService` owns connections and active calls. Under `src/main/services/search`, `searchRequest` builds protobuf requests, `searchErrors` translates transport failures and `searchStreams` batches results. Interactive delivery flushes the last partial batch on failure. Disk delivery waits for each write before consuming the next batch.

Normal and batch search share session lifecycle and field/query policies. `withSearchClient` owns the client session. Both session teardown and progress listener removal use `withCleanup`. A failure during cleanup preserves the original request failure. After a successful request the caller can surface a cleanup warning and keep the result. Batch execution preserves raw nonempty input rows and duplicates. Cancellation is checked between asynchronous stages. Export format descriptors supply extensions and exporter keys explicitly.

Settings, status polling and result actions are composables. Result cards and suggestions communicate through typed props and events. Status polling stops on unmount and ignores late replies. `useSearchResults` exposes in-memory groups separately from the source list shared with disk searches. Saving a result uses the notes store. Each result set owns its pending and saved source IDs. An old completion cannot unlock a new save for the same source. Clipboard feedback follows only the latest copy in the current results.

Per-tab report jobs live in `reportTabWorkflow`, separately from ordinary search orchestration. The search UI store supplies reactive state, tab/query access and report service adapters. The workflow owns collection, cancellation, saving and stale-result guards; clearing a tab invalidates both collection callbacks and pending save notifications without coupling the workflow to Vue.

`searchTabWorkflow.ts` coordinates ordinary search through injected client, history and tab operations. It checks cancellation after disk cleanup and again after connecting. The store owns reactive state, title changes and result accumulators. Closing a tab invalidates delivery to that tab.

Disk searches render at most 36 rows at a time. `searchWindowStart` maps a one-based jump to a zero-based read offset, keeping a full window near either end of the source. The component scrolls to the requested row after rendering and ignores observer callbacks for earlier reads.

The search lists share block boundaries through `searchBlocks` in `utils/searchWindow.ts`. `useVirtualSearchResults` tracks measurements, keyboard focus and source offsets. `useSearchWindow` requests bounded slices from disk and ignores replies from a previous source.

The SQLite worker stages counts, source descriptions, labels, columns and suggestions in `PendingBatch` until the corresponding inserts commit. `spoolProtocol.ts` validates the decoded rows before exposing them to callers. `exportSpool.ts` streams bounded pages up to each source’s initial record count. Disk and in-memory exports share key lookup, row alignment and CSV escaping in `shared/utils`. Excel uses the same column order while preserving numeric and boolean values.

`ReportGraph.vue` coordinates navigation and the fullscreen dialog. `ReportGraphSurface.vue` draws the SVG and tooltip. `ReportGraphDetails.vue` shows the selected node and its relationships.

- `useReportGraphNavigation` maintains the overview and neighborhood pages, selection and visible edges.
- `useReportGraphViewport` coordinates the simulation, pointer gestures, resize observer and animation frames.
- `useReportGraphCamera` handles projection, zoom, keyboard panning and automatic fitting.
- `useReportGraphCaptions` measures labels, builds the source legend and projects edges. The pure `placeGraphAnnotations` function prioritizes nodes and badges before collision detection.
- `useReportGraphPreview` controls pointer and keyboard previews and releases its timeout and Escape listener.

Result cards and file exports omit fields whose values are null, undefined, empty strings or whitespace-only strings. Zero and false remain visible. Original result values and record counts are preserved.

The catalogue store retains the complete source list and applies filtering, sorting and totals before selecting a page. The table renders at most 50 sources at once. Page navigation preserves access to every source and resets the table scroll position; changing a filter or sort starts from the first page, and refreshing clamps the current page when the list shrinks.

## Export

`reportTypes.ts` defines collection progress, graph snapshots and completed or partial reports. `batchReportRunner.ts` owns seed order, cancellation and collector lifetime. `batchReportWriter.ts` loads the Word exporter on the first document and preserves the original sequence number after a failed report. Both single and batch exports use `reportExport.ts`. Under `services/report/docx`, `reportDocument.ts` builds the document body from the rows prepared by `reportRows.ts`. The graph and document both use `reportSourceLabels` to distinguish sources with the same name. `wordMarkup.ts` escapes text and renders paragraphs and tables. `wordPackage.ts` assembles the XML parts, styles and relationships. The outer adapter writes these parts to a DOCX archive.

Shared builders construct TXT, CSV, XLSX workbooks and PDF definitions.

PDF export loads jsPDF on demand. `pdfLayout.ts` describes groups and styles. `pdfRenderer.ts` wraps lines, paginates the report and embeds the used glyphs. During preparation, `npm run build:fonts` compresses the three Roboto 3.011 faces from `src/fonts/roboto` into modules under `.cache/pdf`. Vite bundles the fonts separately. Both adapters share a cache and load regular and medium faces for ordinary exports. Only reports with empty groups request italics. The application includes the Roboto copyright and SIL OFL 1.1 license in `build/public/Roboto-OFL.txt`.

Browser exporters download the output. Filesystem exporters return text or bytes. FileService owns dialogs, reading and writing, including binary detection. Format builders do not choose folders or call IPC.

Exports use the same nonempty-field policy as result cards. CSV and XLSX retain columns populated in any record, keeping empty cells where needed for row alignment. Sources with no populated record fields retain the existing no-data message. DOCX starts with a table of all found searchable values grouped by field, followed by a table of complete record bundles for each concrete database. Identical bundles found in several databases have a row for each database; shared names or identifiers do not merge different records. Actual server aggregates remain explicitly separate rows in the second table with their known or missing database provenance. A brief explanation appears when collection is incomplete; technical history and a duplicate full-record appendix are omitted. The collected report retains its complete records and provenance internally.

To add a field, update its shared descriptor and renderer icon mapping, then check query-contract and field-validation tests. Changing protobuf fields requires coordination with the server. To add an export format, provide its descriptor and browser/filesystem adapters and add content/IO tests. To add persisted data, define the main storage API and narrow preload methods, then place the reactive collection in a store.

## Offline validation

Use Node.js 24 for development and tests. Run `npm run typecheck` to regenerate protobuf declarations and the JSON schema dependency types under `.cache`. The strict Vue and TypeScript check includes the application, scripts, build configuration and every TypeScript file under `tests`, including test doubles and compile-time contracts. Node runs the test suite directly with type stripping. Use both checks in CI.

`npm run build:main` emits the main process and shared modules under `build`, rewrites relative TypeScript imports and copies protobuf definitions, public assets and the portable installer helpers. Electron starts from `build/main/index.js`. Vite builds the renderer and the sandboxed preload. After changing main-process code, rebuild and restart Electron.

`AppUpdateService` coordinates update checks, downloads and installation. `StagedRelease` keeps the downloaded path and verified release metadata together until the file is discarded. File staging and integrity checks live in `releaseFiles.ts` and `releaseDigest.ts`. `PortableInstaller` owns the idle, preparing and prepared states. `portableInstallPlan.ts` verifies the download and stages an exclusive copy beside the launcher. `portableHelper.ts` writes the launch files and waits for the helper token. A failed handoff removes only the candidate created by this attempt and allows a retry. The new process validates the startup configuration and confirms a successful launch in `portableAcknowledgement.ts`.

`portablePaths.ts` defines the marker and backup locations. Legacy cleanup requires a completed run, matching paths and verified installed and backup hashes. Current-protocol runs are excluded.

`useAppUpdates.ts` shares one subscription across mounted consumers. `updateSubscription.ts` discards stale initial reads. `updatePolicy.ts` defines action availability, status text and the manual fallback for a failed installation. A late action from a prior subscription cannot update the new session.

`npm test` exercises the client using fake gRPC, Electron and storage APIs. `npm run test:ui` compiles and renders the extracted result components, including pagination, escaped values and errors. `npm run test:preload` builds the preload and checks its sandbox-compatible bundle and IPC payloads using a fake Electron module. `npm run build:client` builds the main process, renderer and preload without packaging or contacting the backend.

`npm run dev` launches Vite and Electron with a watched preload build. `npm start` builds local assets and loads them directly. `npm run client:check` contacts the configured server and is a separate integration check.

Real server integration and packaged installers require their respective environments.

`npm test` includes an import boundary check for main, shared and renderer code, including scripts in Vue components. After building, `npm run test:visual` exercises the Electron UI with fixture data, including compact attachment pages and conditional record updates.

The records page and row attachments use `GrpcRecordsRepository`. See [records-client.md](records-client.md) for DTOs and concurrent editing.

Search controls use the same field and export format types as Pinia. The report panel consumes the tab workflow state and the summary consumes the completed or partial report. The typed components are listed in `tsconfig.json`.

Search reports use an identifier queue, a result accumulator, an isolated session adapter and a separate DOCX builder. Architecture tests keep Vue, stores and composables out of renderer services. Only the report service adapter imports desktop APIs and the concrete search service within the report directory. See [search-reports.md](search-reports.md) for the collection policy, duplicate handling, batch behavior and current server coverage limitations.
