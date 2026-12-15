# Domain model

The [glossary](glossary.md) defines these concepts for one installation. The [logical data model](er-model.md) covers persistence separately.

## From a vacancy to a result

```mermaid
classDiagram
    direction TB
    Provider "1" --> "0..*" Listing : publishes
    Listing "0..*" --> "1" Job : describes
    Profile "1" --> "0..*" SearchRun : informs
    SavedSearch "0..1" --> "0..*" SearchRun : supplies criteria
    SavedSearch "0..*" --> "1..*" Provider : selects
    SearchRun "1" --> "0..*" Result : records
    Result "0..*" --> "1" Job : identifies
    Result "0..*" --> "1..*" Listing : supported by
    Job "1" --> "0..*" Application : tracked through
    Application "1" --> "1..*" ApplicationEvent : has
```

A saved search supplies reusable criteria. An ad hoc search supplies its own. Each run evaluates the profile and criteria as they stood when the run started. A match is the decision to include a job. The result records that decision, its supporting listings and the reasons available at the time.

For example, two job boards publish the same vacancy. Each board is a provider with its own listing. A search matching both listings produces one result for the job. A manually added job starts out discovered and can have an application before any listing exists.

**Run all searches** starts independent runs. If two searches match the same unseen job, the first run to record it marks it new and the other marks it known. The combined view includes the new job once. Each run keeps its own evidence and outcome.

## Search run lifecycle

```mermaid
stateDiagram-v2
    [*] --> Running
    Running --> Completed : All sources succeeded
    Running --> Partial : Some sources succeeded and others failed
    Running --> Failed : No source succeeded
    Running --> Cancelled : Cancelled or interrupted
    Completed --> [*]
    Partial --> [*]
    Failed --> [*]
    Cancelled --> [*]
```

An empty response can be a success. A source that stops after returning only some pages can leave usable results even if it fails. A run's outcome describes source coverage. Retry creates a new run. If closing the browser interrupts a run, treat it as cancelled and keep committed results.

## Independent histories

- **Listing availability** changes when a provider publishes, updates or withdraws a listing. An outage alone cannot establish withdrawal. A job can outlive every listing.
- **Review** starts unread and becomes viewed when details are opened. Saving and dismissal are reversible, independent choices. Restoring a dismissed job keeps its prior review history.
- **Application tracking** is optional. A job can have several listings and still have a single application history. A genuine new attempt at the same job gets its own record.

## Application lifecycle

Start tracking only when the developer chooses to. **Pending** means the developer plans to apply. **Applied** means the application was submitted externally, even if the employer has yet to reply. The developer can start directly at Applied.

| Current status | Next status available in the web app and to an authorized agent |
| --- | --- |
| Untracked | Pending or Applied |
| Pending | Applied |
| Applied | Interview, Rejected, Offer or Withdrawn |
| Interview | Offer, Rejected or Withdrawn |
| Offer, Rejected or Withdrawn | End of this attempt |

A status change records what happened and when. To fix a mistake, undo the latest change and enter the correct one. Undo restores the preceding status, or clears tracking if it was the first entry. Keep the corrected entry in history with its origin. The developer can undo an agent's update from the browser.

For example, a developer marks a job Pending on Monday and Applied on Tuesday. An agent records Rejected on Wednesday against the wrong application. The developer undoes that entry in the web app and records Interview. Tuesday remains the submission date.
