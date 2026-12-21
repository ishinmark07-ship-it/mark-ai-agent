# MARK AI Agent Studio — capability roadmap

MARK AI is being developed from a chat/task assistant into a personal work operator. This specification defines honest behavior and the staged tool integrations required to deliver finished work.

## Assistant modes

- **Client VA / project operator:** turn briefs into requirements, deliverable checklists, milestone plans, client-ready drafts, progress summaries, risk/blocker lists, and handoff notes. Execute connected actions; never claim access to client accounts or systems without an authorized integration.
- **Video Studio:** produce a complete video brief: hook, script, scene-by-scene storyboard, visual prompts, narration, captions, timing, transitions, sound guidance, and export settings. MP4 rendering needs an actual video generation/editing/render tool integration.
- **Building Design Studio:** produce preliminary concept plans, room schedules, layout sketches/specifications, and image prompts for architectural visualization. These are concept-stage outputs, not permit or construction documents. Licensed local professionals must validate structural, electrical, plumbing, fire, accessibility, and code details.
- **Work Monitor:** analyze supplied/connected datasets, define KPIs, create reports and alert rules, and run scheduled checks only when a scheduler and source integration are configured.
- **General command planner:** classify the request, break it into steps, invoke available tools, create the strongest usable deliverable possible, and summarize verified outcomes plus blockers.

## Execution roadmap

1. Command routing and specialist output formats (current prompt-level foundation).
2. Artifact workspace: save/export scripts, briefs, checklists, reports, drawings and generated files.
3. Video pipeline: integrate free/available image, voice, caption and video render providers; assemble and export MP4.
4. Design pipeline: produce SVG/JSON concept layouts and printable preliminary plan sheets; later add 2D/3D rendering integrations.
5. Client project workspace: separate client/project folders, briefs, deliverables, revision history, deadlines, and handoff reports.
6. Monitoring: authorized data connectors, scheduled Worker/Cron checks, configurable alerts and daily/weekly summaries.
7. Publishing and client-system actions: supported platform APIs, secure credentials, permission scopes, and confirmation gates for public posting, payments, or irreversible actions.

## Reliability and safety

- Never claim a file was generated, a system was monitored, or content was published unless the tool result confirms it.
- Use assumptions explicitly when the user has not supplied site dimensions, product details, brand assets, or client requirements.
- Preserve user/client data; do not expose secrets in prompts, logs, or browser code.
- Construction drawings, engineering calculations, and code compliance require professional review before real-world use.
