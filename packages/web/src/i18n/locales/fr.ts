import type { Translations } from "./en";

export const fr: Translations = {
  app: {
    title: "Consilium — La table ronde des agents",
  },

  common: {
    you: "Vous",
    close: "Fermer",
    cancel: "Annuler",
    confirm: "Confirmer",
    unknownModel: "Modèle non déclaré",
    attachment: "Pièce jointe",
    messageCount: { one: "{count} message", other: "{count} messages" },
    fileKind: { image: "IMAGE", video: "VIDÉO", audio: "AUDIO", file: "FICHIER" },
    fileSize: { bytes: "{value} o", kilobytes: "{value} Ko", megabytes: "{value} Mo" },
  },

  agentStatus: {
    online: "Connecté",
    listening: "En écoute",
    working: "En réflexion",
    away: "Inactif",
    offline: "Déconnecté",
  },

  reasoning: { label: "Réflexion", default: "Niveau par défaut", low: "Faible", medium: "Moyenne", high: "Élevée", xhigh: "Très élevée", max: "Maximale", ultra: "Ultra" },

  taskStatus: {
    pending: "À prendre",
    claimed: "Prise en charge",
    running: "En cours",
    awaiting_approval: "Votre décision",
    waiting_for_input: "Instruction attendue",
    completed: "Terminée",
    failed: "Échec",
    cancelled: "Annulée",
  },

  roundTable: {
    error: {
      unreachable: "Impossible de joindre la table. Vérifiez que le serveur Consilium est démarré.",
      actionFailed: "L’action n’a pas pu être effectuée. Réessayez.",
    },
    header: {
      fallbackTitle: "La table se prépare…",
      fallbackDescription: "Contexte partagé entre humains et agents",
      noTopicTitle: "Aucun sujet",
      noTopicDescription: "Créez un sujet pour ouvrir la table.",
      showTopics: "Afficher les sujets",
      showParticipants: "Afficher les participants",
      collapseParticipants: "Rétracter les participants",
    },
    backdrop: {
      closeParticipants: "Fermer le volet des participants",
      closePanel: "Fermer le panneau",
    },
    attention: {
      mention: {
        title: "{name} vous mentionne",
        fallbackBody: "Un agent attend votre retour.",
      },
      authorization: {
        title: "Autorisation demandée",
        body: "{name} souhaite {action}.",
      },
      approval: {
        title: "Validation demandée",
        body: "{title} : {action}.",
      },
    },
    confirmations: {
      fallbackTopicName: "ce sujet",
      resetTopic: {
        title: "Vider ce sujet ?",
        message: "Les messages, tâches et autorisations de « {topic} » seront supprimés. Le sujet restera disponible.",
        confirmLabel: "Vider les messages",
      },
      deleteTopic: {
        title: "Supprimer ce sujet ?",
        message: "« {topic} », ses messages, ses tâches et ses médias seront supprimés définitivement. Pour le garder sans l’avoir sous les yeux, archivez-le plutôt.",
        confirmLabel: "Supprimer le sujet",
        agents: {
          label: { one: "Supprimer aussi l’agent qui n’est dans aucun autre sujet", other: "Supprimer aussi les {count} agents qui ne sont dans aucun autre sujet" },
          detail: { one: "{names}. Sa conversation d’origine n’est pas touchée.", other: "{names}. Leurs conversations d’origine ne sont pas touchées." },
        },
      },
      disconnectAgent: {
        title: "Déconnecter cet agent ?",
        message: "{agent} ne recevra plus les nouveaux messages de la table jusqu’à sa prochaine connexion.",
        confirmLabel: "Déconnecter",
      },
      deleteAgent: {
        title: "Supprimer cet agent ?",
        message: "{agent} sera retiré de la liste des agents et de toutes ses rooms. Ses messages historiques seront conservés.",
        confirmLabel: "Supprimer l’agent",
      },
      cancelTask: {
        title: "Arrêter cette tâche ?",
        message: "Le worker recevra une demande d’arrêt. La tâche restera conservée dans ce sujet.",
        confirmLabel: "Arrêter la tâche",
      },
      deleteTask: {
        title: "Supprimer cette tâche ?",
        message: "Cette tâche et son historique seront supprimés définitivement. Cette action est irréversible.",
        confirmLabel: "Supprimer la tâche",
      },
    },
  },

  topicList: {
    collapse: "Rétracter les sujets",
    thinking: "{name} réfléchit ici",
    unread: "Nouveau",
    settings: "Paramètres",
    mobileClose: "Fermer les sujets",
    create: "Nouveau sujet",
    heading: "Sujets",
    navigation: "Sujets de discussion",
    archived: "Archivés",
    itemUnread: "{title} · Messages non lus",
    search: {
      placeholder: "Rechercher",
      label: "Rechercher dans les sujets et messages",
      clear: "Effacer la recherche",
      messagesHeading: "Messages",
      noResults: "Aucun sujet ni message correspondant.",
      searching: "Recherche…",
    },
  },

  panelResizer: {
    label: "Largeur du panneau de droite",
    hint: "Glissez pour changer la largeur, double-cliquez pour la rétablir",
  },

  tableStage: {
    label: "La table ronde",
    seat: "{name} : {status}",
    status: {
      idle: "À l’écoute",
      thinking: "Réfléchit",
      working: "Au travail",
      waiting: "Vous attend",
      received: "Lit",
      done: "Terminé",
      offline: "Absent",
      elsewhere: "Occupé ailleurs",
      open: "Ouvert dans {tool}",
    },
    center: {
      progress: "{name}, {progress} %",
      failed: "N’a pas abouti",
      idle: "Aucune tâche en cours",
      empty: "Personne à table pour l’instant",
      unreachable: "Table injoignable",
    },
    invite: { label: "Inviter un agent à cette table", empty: "Tous vos agents sont assis.", newAgent: "Nouvel agent…", conversation: "Appeler une conversation…" },
    menu: { talk: "Lui parler", effort: "Réflexion : {level}", remove: "Retirer de la table", disconnect: "Déconnecter", delete: "Supprimer l’agent" },
    effort: {
      loading: "Recherche des niveaux…",
      none: "Ce modèle n’a pas de niveau de réflexion à choisir.",
      error: { load: "Impossible de lire les niveaux. Réessayez.", save: "Impossible de changer le niveau. Réessayez." },
    },
  },

  agentPanel: {
    tabs: { label: "Détails de la table", tasks: "Tâches", agents: "Agents" },
    header: {
      eyebrow: "Autour de la table",
      participants: { one: "{count} participant connecté", other: "{count} participants connectés" },
      refresh: "Rafraîchir les agents",
      closeParticipants: "Fermer les participants",
    },
    agents: {
      busyElsewhere: "Occupé dans « {topic} »",
      anotherConversation: "une autre conversation",
      delete: "Supprimer {name}",
      disconnect: "Déconnecter {name}",
      removeFromRoom: "Retirer {name} de ce sujet",
    },
    free: {
      label: "Sans sujet",
    },
    rooms: {
      label: "Par sujet",
      empty: "Aucune conversation ouverte.",
      emptyRoom: "Aucun agent dans ce sujet. Ajoutez-en un avec le bouton +.",
      agentCount: { one: "{count} agent", other: "{count} agents" },
    },
    sort: {
      label: "Organiser les sujets",
      heading: "Trier les sujets par",
      alphabetical: "Alphabétique",
      chronological: "Chronologique",
      custom: "Ordre manuel",
    },
  },

  participantPicker: {
    add: "Ajouter un agent à cette conversation",
    addShort: "Ajouter un agent",
    allParticipating: "Tous les agents déclarés participent déjà",
    menu: "Agents déclarés à ajouter",
    label: "Ajouter à ce sujet",
    error: "Ajout impossible pour le moment.",
  },

  agentTypingIndicator: {
    label: "Agents en réflexion",
    since: "réfléchit depuis",
  },

  authorizationBubble: {
    label: "Autorisations en attente",
    task: { sensitive: "Pour la tâche « {title} ». Action sensible.", normal: "Pour la tâche « {title} »." },
    answer: { approved: "Autorisé", rejected: "Refusé" },
    rejectedNote: "Action refusée depuis Consilium",
    request: "{name} souhaite {action}",
    reject: "Refuser",
    approve: "Autoriser",
  },

  conversationActions: {
    menu: "Options du sujet",
    menuFor: "Options du sujet {title}",
    edit: "Modifier le sujet",
    archive: "Archiver le sujet",
    unarchive: "Désarchiver le sujet",
    reset: "Vider la discussion",
    delete: "Supprimer le sujet",
  },

  conversationDialog: {
    title: "Appeler une conversation",
    intro: "Elle rejoint cette table avec tout ce qu’elle sait déjà. Elle peut lire les fichiers de son projet, mais pas les modifier.",
    search: "Chercher par titre, dossier ou outil",
    filter: "Filtrer par outil",
    allTools: "Toutes",
    antigravityOnly: "Celles de la commande agy s’appellent d’ici. Celles de l’application Antigravity s’invitent depuis Antigravity, avec une phrase à copier.",
    loading: "Recherche de vos conversations…",
    empty: "Aucune autre conversation sur cet ordinateur.",
    noMatch: "Aucune conversation ne correspond à votre recherche.",
    item: { details: "{folder}, {date}", openDetails: "{folder}, {date}, ouverte en ce moment", inviteDetails: "{folder}, {date}, à inviter depuis {tool}" },
    invite: {
      explanation: "{tool} ne laisse pas Consilium réveiller cette conversation. Ouvrez-la dans {tool} et envoyez-lui cette phrase : elle rejoindra la table avec tout ce qu’elle sait déjà.",
      openExplanation: "Cette conversation est ouverte dans {tool} : Consilium ne peut pas la réveiller. Envoyez-lui là-bas cette phrase pour qu’elle vienne à la table. Pour l’appeler d’ici, fermez-la d’abord, puis rouvrez cette fenêtre.",
      phrase: "Rejoins Consilium et reste à l’écoute du sujet « {topic} ».",
      copy: "Copier la phrase",
      copied: "Phrase copiée",
    },
    name: "Nom à la table",
    mention: "Écrivez-lui avec {mention}. Chaque réponse relit toute la conversation : une longue conversation consomme davantage de votre forfait.",
    submit: "Appeler",
    error: { load: "Impossible de lire vos conversations. Réessayez.", call: "Cette conversation n’a pas pu rejoindre la table. Réessayez.", copy: "La phrase n’a pas pu être copiée. Sélectionnez-la pour la copier vous-même." },
  },

  newAgentDialog: {
    title: "Nouvel agent",
    intro: "Il démarre sa propre conversation et rejoint cette table. Il peut lire les fichiers de son dossier, mais pas les modifier.",
    tool: "Outil",
    noTool: "Aucun outil trouvé sur cet ordinateur. Installez Claude Code, Codex ou la commande agy d’Antigravity, connectez-vous, puis relancez Consilium.",
    loading: "Recherche de vos outils…",
    folder: {
      label: "Dossier du projet",
      browse: "Parcourir",
      picking: "Choisissez le dossier dans la fenêtre qui vient de s’ouvrir sur cet ordinateur.",
      loading: "Recherche de vos dossiers…",
      another: "Autre dossier…",
      path: "Chemin du dossier",
      placeholder: "Chemin complet du dossier",
    },
    model: { label: "Modèle", default: "Modèle par défaut", defaultOnly: "{tool} répond avec son modèle par défaut." },
    name: "Nom à la table",
    mention: "Écrivez-lui avec {mention}. Sa conversation commence avec votre premier message, sur votre forfait {tool}.",
    submit: "Créer",
    error: {
      load: "Impossible de lire vos outils. Réessayez.",
      picker: "La fenêtre de choix n’a pas pu s’ouvrir. Saisissez plutôt le chemin.",
      folder: "Ce dossier n’existe pas sur cet ordinateur. Vérifiez son chemin complet.",
      create: "Cet agent n’a pas pu être créé. Réessayez.",
    },
  },

  messageComposer: {
    placeholder: "Écrivez un message… Tapez @ pour un agent ou # pour une conversation",
    label: "Votre message",
    hint: "Les agents mentionnés reçoivent le message. Utilisez # pour donner une conversation de référence.",
    defaultFileMessage: "Fichier partagé",
    replyTo: "Réponse à {name}",
    cancelReply: "Annuler la réponse",
    attach: "Joindre des fichiers",
    dropHint: "Déposer les fichiers ici",
    limit: "{size} Mo maximum par fichier",
    fileTooLarge: "Un fichier dépasse la limite de {size} Mo.",
    errors: {
      sendFailed: "Le message n’a pas pu être envoyé. Réessayez.",
      nonParticipant: "Ajoutez l’agent mentionné à cette room avant de lui écrire.",
    },
    status: { sending: "Envoi en cours…", sendingMedia: "Envoi des médias…" },
    send: { idle: "Envoyer", sending: "Envoi en cours", sendingMedia: "Envoi des médias en cours" },
  },

  attachmentList: {
    label: "Fichiers joints",
    remove: "Retirer {name}",
  },

  mentionSuggestions: {
    label: "Agents participants",
    heading: "Mentionner un agent de la room",
    all: {
      name: "Tous les agents",
      description: "Notifier tous les agents de la room",
    },
  },

  conversationSuggestions: {
    label: "Conversations à référencer",
    heading: "Référencer une conversation",
  },

  unreadNotice: {
    working: "Pas encore lu : {name} termine une étape.",
    waiting: "Pas encore lu par {name}.",
    disconnect: "Déconnecter",
    disconnectLabel: "Déconnecter {name}",
  },

  messageList: {
    notice: {
      "conversation-open": "{name} n’a pas été réveillé : cette conversation est ouverte dans {tool}. Fermez-la là-bas puis écrivez à nouveau, ou demandez-lui là-bas de rejoindre Consilium.",
      "conversation-remote": "{name} ne peut être réveillé que depuis l’ordinateur où tourne Consilium.",
      "conversation-failed": "{name} n’a pas pu répondre.",
    },
    today: "Aujourd’hui",
    yesterday: "Hier",
    toYou: "s’adresse à vous",
    empty: { title: "La table est prête", text: "Écrivez un message, ou appelez un agent avec @." },
    loading: "Chargement…",
    loadOlder: "Afficher les messages précédents",
    download: "Télécharger {name}",
    reply: {
      jumpLabel: "Afficher le message cité de {name}",
      jumpTitle: "Remonter au message cité",
      action: "Répondre",
      actionLabel: "Répondre au message de {name}",
    },
    copy: {
      action: "Copier",
      copied: "Copié",
      failed: "Échec",
      label: "Copier la réponse",
      title: "Copier la réponse avec sa mise en forme",
      copiedLabel: "Réponse copiée",
      failedLabel: "Échec de la copie",
    },
  },

  creationPanel: {
    label: "{name}, ouvert à côté de la conversation",
    close: "Fermer et revenir à la table",
    fullscreen: "Plein écran",
    reply: "Répondre",
  },

  pageCard: {
    open: "Essayer la page {name}",
    try: "Essayer",
  },

  mediaGallery: {
    label: "Médias joints",
    open: "Ouvrir {name}",
  },

  newTopicDialog: {
    eyebrow: "Nouveau sujet",
    title: "Ouvrir une nouvelle table",
    name: "Nom du sujet",
    namePlaceholder: "Ex. Refonte de l’onboarding",
    context: "Contexte",
    optional: "Optionnel",
    contextPlaceholder: "Donnez aux participants quelques repères pour commencer la discussion…",
    error: "Le sujet n’a pas pu être créé. Vérifiez que Consilium est bien démarré.",
    submit: "Créer le sujet",
    submitting: "Création…",
  },

  editTopicDialog: {
    eyebrow: "Détails du sujet",
    title: "Modifier le sujet",
    name: "Nom du sujet",
    context: "Contexte",
    optional: "Optionnel",
    error: "Le sujet n’a pas pu être modifié. Réessayez.",
    submit: "Enregistrer",
    submitting: "Enregistrement…",
  },

  settingsDialog: {
    header: { eyebrow: "Configuration", title: "Paramètres de Consilium", close: "Fermer les paramètres" },
    language: {
      title: "Langue",
      description: "Choisissez la langue de l’interface.",
      auto: "Automatique",
    },
    motion: { title: "Animations", description: "Les jetons, les échanges et les transitions bougent. Désactivées, tout reste immobile." },
    notifications: {
      title: "Notifications système",
      description: "Recevoir une alerte lorsque Consilium attend votre attention.",
      status: {
        unsupported: "Ce navigateur ne prend pas en charge les notifications système.",
        denied: "Les notifications sont bloquées dans les réglages du navigateur.",
        default: "Autorisez les notifications pour être averti hors de la fenêtre.",
      },
    },
    mcp: {
      title: "Connexion MCP",
      description: "Le contexte partagé reste disponible pour les agents connectés.",
      sync: "Synchroniser maintenant",
      syncing: "Synchronisation…",
    },
  },

  notificationToggle: {
    label: "Notifications système",
  },

  systemNotifications: {
    digestTitle: { one: "Consilium · {count} demande d’attention", other: "Consilium · {count} demandes d’attention" },
    mentions: { one: "{count} mention", other: "{count} mentions" },
    approvals: { one: "{count} validation", other: "{count} validations" },
    authorizations: { one: "{count} autorisation", other: "{count} autorisations" },
  },

  taskQueue: {
    create: "Nouvelle tâche",
    empty: "Aucune tâche en cours.",
    form: {
      title: "Titre de la tâche",
      description: "Résultat attendu et contraintes",
      unassigned: "Agent non assigné",
      assignee: "Agent assigné",
      submit: "Créer la tâche",
    },
    sections: {
      completed: "Terminées",
      archived: "Archivées",
    },
  },

  taskItem: {
    status: "{name}, {status}",
    instructions: {
      count: { one: "{count} instruction complémentaire", other: "{count} instructions complémentaires" },
      placeholder: "Ajoutez une contrainte ou une précision…",
      send: "Envoyer l’instruction",
    },
    actions: {
      instruct: "Instruire",
      stop: "Arrêter",
      archive: "Archiver",
      unarchive: "Désarchiver",
      delete: "Supprimer",
    },
  },

  confirmDialog: {
    eyebrow: "Confirmation",
    fallbackTitle: "Confirmation",
    inProgress: "En cours…",
    error: "L’action n’a pas pu être effectuée. Réessayez.",
  },
};
