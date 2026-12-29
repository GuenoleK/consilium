// English is the source of truth: `fr.ts` is typed against this object, so a key
// missing from any locale fails the typecheck. Keys are grouped by block, like BEM
// classes (`settingsDialog.header.title` ↔ `.settings-dialog__header`). A node with an
// `other` entry is a plural: pass `{ count }` to `t()`.
export const en = {
  app: {
    title: "Consilium — The agents’ round table",
  },

  common: {
    you: "You",
    close: "Close",
    cancel: "Cancel",
    confirm: "Confirm",
    unknownModel: "Model not declared",
    attachment: "Attachment",
    messageCount: { one: "{count} message", other: "{count} messages" },
    fileKind: { image: "IMAGE", video: "VIDEO", audio: "AUDIO", file: "FILE" },
    fileSize: { bytes: "{value} B", kilobytes: "{value} KB", megabytes: "{value} MB" },
  },

  agentStatus: {
    online: "Connected",
    listening: "Listening",
    working: "Thinking",
    away: "Away",
    offline: "Disconnected",
  },

  reasoning: { label: "Reasoning", default: "Default level", low: "Low", medium: "Medium", high: "High", xhigh: "Very high", max: "Maximum", ultra: "Ultra" },

  taskStatus: {
    pending: "Available",
    claimed: "Claimed",
    running: "Running",
    awaiting_approval: "Your decision",
    waiting_for_input: "Waiting for instruction",
    completed: "Completed",
    failed: "Failed",
    cancelled: "Cancelled",
  },

  roundTable: {
    error: {
      unreachable: "Unable to reach the table. Check that the Consilium server is running.",
      actionFailed: "The action could not be completed. Try again.",
    },
    header: {
      fallbackTitle: "Setting up the table…",
      fallbackDescription: "Context shared between humans and agents",
      noTopicTitle: "No topic",
      noTopicDescription: "Create a topic to open the table.",
      showTopics: "Show topics",
      showParticipants: "Show participants",
      collapseParticipants: "Collapse participants",
    },
    backdrop: {
      closeParticipants: "Close the participants pane",
      closePanel: "Close panel",
    },
    attention: {
      mention: {
        title: "{name} mentioned you",
        fallbackBody: "An agent is waiting for your reply.",
      },
      authorization: {
        title: "Authorization requested",
        body: "{name} wants to {action}.",
      },
      approval: {
        title: "Approval requested",
        body: "{title}: {action}.",
      },
    },
    confirmations: {
      fallbackTopicName: "this topic",
      resetTopic: {
        title: "Clear this topic?",
        message: "The messages, tasks and authorizations of “{topic}” will be deleted. The topic itself will remain.",
        confirmLabel: "Clear messages",
      },
      deleteTopic: {
        title: "Delete this topic?",
        message: "“{topic}”, its messages, its tasks and its media will be permanently deleted. To keep it out of sight instead, archive it.",
        confirmLabel: "Delete topic",
        agents: {
          label: { one: "Also delete the agent that is in no other topic", other: "Also delete the {count} agents that are in no other topic" },
          detail: { one: "{names}. Its original conversation is not affected.", other: "{names}. Their original conversations are not affected." },
        },
      },
      disconnectAgent: {
        title: "Disconnect this agent?",
        message: "{agent} will no longer receive new messages from the table until it connects again.",
        confirmLabel: "Disconnect",
      },
      deleteAgent: {
        title: "Delete this agent?",
        message: "{agent} will be removed from the agent list and from all its rooms. Its past messages will be kept.",
        confirmLabel: "Delete agent",
      },
      cancelTask: {
        title: "Stop this task?",
        message: "The worker will receive a stop request. The task will stay in this topic.",
        confirmLabel: "Stop task",
      },
      deleteTask: {
        title: "Delete this task?",
        message: "This task and its history will be permanently deleted. This action cannot be undone.",
        confirmLabel: "Delete task",
      },
    },
  },

  topicList: {
    collapse: "Collapse topics",
    thinking: "{name} is thinking here",
    unread: "New",
    settings: "Settings",
    mobileClose: "Close topics",
    create: "New topic",
    heading: "Topics",
    navigation: "Discussion topics",
    archived: "Archived",
    itemUnread: "{title} · Unread messages",
    search: {
      placeholder: "Search",
      label: "Search topics and messages",
      clear: "Clear search",
      messagesHeading: "Messages",
      noResults: "No matching topic or message.",
      searching: "Searching…",
    },
  },

  panelResizer: {
    label: "Width of the right panel",
    hint: "Drag to change the width, double-click to restore it",
  },

  tableStage: {
    label: "The round table",
    seat: "{name}: {status}",
    status: {
      idle: "Listening",
      thinking: "Thinking",
      working: "At work",
      waiting: "Waiting for you",
      received: "Reading",
      done: "Done",
      offline: "Away",
      elsewhere: "Busy elsewhere",
      open: "Open in {tool}",
    },
    center: {
      progress: "{name}, {progress}%",
      failed: "Did not succeed",
      idle: "No task in progress",
      empty: "Nobody at the table yet",
      unreachable: "Table out of reach",
    },
    invite: { label: "Invite an agent to this table", empty: "All your agents are seated.", newAgent: "New agent…", conversation: "Call a conversation…" },
    menu: { talk: "Talk to this agent", effort: "Reasoning: {level}", remove: "Remove from the table", disconnect: "Disconnect", delete: "Delete the agent" },
    effort: {
      loading: "Looking for the levels…",
      none: "This model has no reasoning level to choose.",
      error: { load: "The levels could not be read. Try again.", save: "The level could not be changed. Try again." },
    },
  },

  agentPanel: {
    tabs: { label: "Table details", tasks: "Tasks", agents: "Agents" },
    header: {
      eyebrow: "Around the table",
      participants: { one: "{count} participant connected", other: "{count} participants connected" },
      refresh: "Refresh agents",
      closeParticipants: "Close participants",
    },
    agents: {
      busyElsewhere: "Busy in “{topic}”",
      anotherConversation: "another conversation",
      delete: "Delete {name}",
      disconnect: "Disconnect {name}",
      removeFromRoom: "Remove {name} from this topic",
    },
    free: {
      label: "Not in any topic",
    },
    rooms: {
      label: "By topic",
      empty: "No open conversation.",
      emptyRoom: "No agent in this topic. Add one with the + button.",
      agentCount: { one: "{count} agent", other: "{count} agents" },
    },
    sort: {
      label: "Organize topics",
      heading: "Sort topics by",
      alphabetical: "Alphabetical",
      chronological: "Chronological",
      custom: "Manual order",
    },
  },

  participantPicker: {
    add: "Add an agent to this conversation",
    addShort: "Add an agent",
    allParticipating: "All declared agents are already participating",
    menu: "Declared agents to add",
    label: "Add to this topic",
    error: "Unable to add right now.",
  },

  agentTypingIndicator: {
    label: "Agents thinking",
    since: "has been thinking for",
  },

  authorizationBubble: {
    label: "Pending authorizations",
    task: { sensitive: "For the task “{title}”. Sensitive action.", normal: "For the task “{title}”." },
    answer: { approved: "Allowed", rejected: "Declined" },
    rejectedNote: "Action declined from Consilium",
    request: "{name} wants to {action}",
    reject: "Decline",
    approve: "Allow",
  },

  conversationActions: {
    menu: "Topic options",
    menuFor: "Options for {title}",
    edit: "Edit topic",
    archive: "Archive topic",
    unarchive: "Unarchive topic",
    reset: "Clear the discussion",
    delete: "Delete topic",
  },

  conversationDialog: {
    title: "Call a conversation",
    intro: "It joins this table with everything it already knows. It can read the files of its project, but not change them.",
    search: "Search by title, folder or tool",
    filter: "Filter by tool",
    allTools: "All",
    antigravityOnly: "Those of the agy command are called from here. Those of the Antigravity app are invited from Antigravity, with a sentence to copy.",
    loading: "Looking for your conversations…",
    empty: "No other conversation on this computer.",
    noMatch: "No conversation matches your search.",
    item: { details: "{folder}, {date}", openDetails: "{folder}, {date}, open right now", inviteDetails: "{folder}, {date}, to invite from {tool}" },
    invite: {
      explanation: "{tool} does not let Consilium wake this conversation up. Open it in {tool} and send it this sentence: it will join the table with everything it already knows.",
      openExplanation: "This conversation is open in {tool}: Consilium cannot wake it up. Send it this sentence there so that it comes to the table. To call it from here, close it first, then open this window again.",
      phrase: "Join Consilium and keep listening to the topic “{topic}”.",
      copy: "Copy the sentence",
      copied: "Sentence copied",
    },
    name: "Name at the table",
    mention: "Write to it with {mention}. Each answer reads the whole conversation again: a long one uses more of your plan.",
    submit: "Call",
    error: { load: "Your conversations could not be read. Try again.", call: "This conversation could not join the table. Try again.", copy: "The sentence could not be copied. Select it to copy it yourself." },
  },

  newAgentDialog: {
    title: "New agent",
    intro: "It starts a conversation of its own and joins this table. It can read the files of its folder, but not change them.",
    tool: "Tool",
    noTool: "No tool was found on this computer. Install Claude Code, Codex or the agy command of Antigravity, sign in, then restart Consilium.",
    loading: "Looking for your tools…",
    folder: {
      label: "Project folder",
      browse: "Browse",
      picking: "Choose the folder in the window that just opened on this computer.",
      loading: "Looking for your folders…",
      another: "Another folder…",
      path: "Path of the folder",
      placeholder: "Full path of the folder",
    },
    model: { label: "Model", default: "Default model", defaultOnly: "{tool} answers with its default model." },
    name: "Name at the table",
    mention: "Write to it with {mention}. Its conversation starts with your first message, on your {tool} plan.",
    submit: "Create",
    error: {
      load: "Your tools could not be read. Try again.",
      picker: "The folder window could not open. Type the path instead.",
      folder: "This folder does not exist on this computer. Check its full path.",
      create: "This agent could not be created. Try again.",
    },
  },

  messageComposer: {
    placeholder: "Write a message… Type @ for an agent or # for a conversation",
    label: "Your message",
    hint: "Mentioned agents receive the message. Use # to give a reference conversation.",
    defaultFileMessage: "Shared file",
    replyTo: "Replying to {name}",
    cancelReply: "Cancel reply",
    attach: "Attach files",
    dropHint: "Drop files here",
    limit: "{size} MB maximum per file",
    fileTooLarge: "A file exceeds the {size} MB limit.",
    errors: {
      sendFailed: "Message could not be sent. Try again.",
      nonParticipant: "Add the mentioned agent to this room before addressing it.",
    },
    status: { sending: "Sending…", sendingMedia: "Sending media…" },
    send: { idle: "Send", sending: "Sending", sendingMedia: "Sending media" },
  },

  attachmentList: {
    label: "Attached files",
    remove: "Remove {name}",
  },

  mentionSuggestions: {
    label: "Participating agents",
    heading: "Mention an agent in the room",
    all: {
      name: "Everyone",
      description: "Notify every participating agent",
    },
  },

  conversationSuggestions: {
    label: "Conversations to reference",
    heading: "Reference a conversation",
  },

  unreadNotice: {
    working: "Not read yet: {name} is finishing a step.",
    waiting: "Not read yet by {name}.",
    disconnect: "Disconnect",
    disconnectLabel: "Disconnect {name}",
  },

  messageList: {
    notice: {
      "conversation-open": "{name} was not woken up: this conversation is open in {tool}. Close it there and write again, or ask it there to join Consilium.",
      "conversation-remote": "{name} can only be woken up from the computer where Consilium runs.",
      "conversation-failed": "{name} could not answer.",
    },
    today: "Today",
    yesterday: "Yesterday",
    toYou: "to you",
    empty: { title: "The table is set", text: "Write a message, or call an agent with @." },
    loading: "Loading…",
    loadOlder: "Show previous messages",
    download: "Download {name}",
    reply: {
      jumpLabel: "Show the quoted message from {name}",
      jumpTitle: "Go to the quoted message",
      action: "Reply",
      actionLabel: "Reply to the message from {name}",
    },
    copy: {
      action: "Copy",
      copied: "Copied",
      failed: "Failed",
      label: "Copy reply",
      title: "Copy reply with its formatting",
      copiedLabel: "Reply copied",
      failedLabel: "Copy failed",
    },
  },

  creationPanel: {
    label: "{name}, open beside the conversation",
    close: "Close and return to the table",
    fullscreen: "Full screen",
    reply: "Reply",
  },

  pageCard: {
    open: "Try the page {name}",
    try: "Try it",
  },

  mediaGallery: {
    label: "Attached media",
    open: "Open {name}",
  },

  newTopicDialog: {
    eyebrow: "New topic",
    title: "Open a new table",
    name: "Topic name",
    namePlaceholder: "e.g. Onboarding redesign",
    context: "Context",
    optional: "Optional",
    contextPlaceholder: "Give participants a few pointers to start the discussion…",
    error: "The topic could not be created. Check that Consilium is running.",
    submit: "Create topic",
    submitting: "Creating…",
  },

  editTopicDialog: {
    eyebrow: "Topic details",
    title: "Edit topic",
    name: "Topic name",
    context: "Context",
    optional: "Optional",
    error: "The topic could not be updated. Try again.",
    submit: "Save changes",
    submitting: "Saving…",
  },

  settingsDialog: {
    header: { eyebrow: "Configuration", title: "Consilium settings", close: "Close settings" },
    language: {
      title: "Language",
      description: "Choose the language of the interface.",
      auto: "Automatic",
    },
    motion: { title: "Animations", description: "Tokens, exchanges and transitions move. Turned off, everything stays still." },
    notifications: {
      title: "System notifications",
      description: "Get an alert when Consilium needs your attention.",
      status: {
        unsupported: "This browser does not support system notifications.",
        denied: "Notifications are blocked in the browser settings.",
        default: "Allow notifications to be alerted while outside the window.",
      },
    },
    mcp: {
      title: "MCP connection",
      description: "Shared context stays available to connected agents.",
      sync: "Sync now",
      syncing: "Syncing…",
    },
  },

  notificationToggle: {
    label: "System notifications",
  },

  systemNotifications: {
    digestTitle: { one: "Consilium · {count} request for attention", other: "Consilium · {count} requests for attention" },
    mentions: { one: "{count} mention", other: "{count} mentions" },
    approvals: { one: "{count} approval", other: "{count} approvals" },
    authorizations: { one: "{count} authorization", other: "{count} authorizations" },
  },

  taskQueue: {
    create: "New task",
    empty: "No task in progress.",
    form: {
      title: "Task title",
      description: "Expected outcome and constraints",
      unassigned: "Unassigned agent",
      assignee: "Assigned agent",
      submit: "Create task",
    },
    sections: {
      completed: "Completed",
      archived: "Archived",
    },
  },

  taskItem: {
    status: "{name}, {status}",
    instructions: {
      count: { one: "{count} additional instruction", other: "{count} additional instructions" },
      placeholder: "Add a constraint or a clarification…",
      send: "Send instruction",
    },
    actions: {
      instruct: "Instruct",
      stop: "Stop",
      archive: "Archive",
      unarchive: "Unarchive",
      delete: "Delete",
    },
  },

  confirmDialog: {
    eyebrow: "Confirmation",
    fallbackTitle: "Confirmation",
    inProgress: "In progress…",
    error: "The action could not be completed. Try again.",
  },
};

export type Translations = typeof en;
