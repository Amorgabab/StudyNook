/* StudyNook · help/help-fr.js — Articles d’aide (français). Même structure que help-en.js. */
(function (root) {
  root.NookHelp = root.NookHelp || {};
  root.NookHelp.fr = [
    {
      id: 'start', icon: 'rocket', title: 'Bien démarrer',
      lead: 'StudyNook est un minuteur de concentration qui ferme les applis et bloque les sites qui vous distraient pendant vos études. Tout reste sur votre ordinateur.',
      blocks: [
        { h: 'Votre première session' },
        { ol: [
          'Ouvrez **Tâches** et ajoutez ce que vous voulez étudier (facultatif).',
          'Dans **Concentration**, choisissez **Pomodoro** (tours avec pauses) ou **Concentration libre** (un seul bloc de la durée voulue).',
          'Choisissez une tâche dans la liste **Tâches** si vous voulez que le temps lui soit compté.',
          'Appuyez sur **Commencer**. Le minuteur continue même si vous masquez la fenêtre.'
        ] },
        { h: 'Activer le blocage' },
        { ul: [
          '**Applications** : ajoutez les programmes qui vous distraient. Pendant la concentration, ils sont fermés après un court avertissement.',
          '**Sites web** : ajoutez les sites qui vous distraient, puis installez et associez l’extension (voir **Bloquer des sites**).'
        ] },
        { h: 'Où se trouve le minuteur' },
        { p: 'Fermer la fenêtre quitte StudyNook quand rien n’a besoin de continuer. Il se masque dans la barre des tâches (en bas à droite) si une session est en cours, si le garde ou le blocage de sites fonctionne en permanence, ou si vous activez Réglages → Général → Rester dans la barre des tâches. Pendant une session, un petit **mini minuteur** reste au-dessus des autres fenêtres ; cliquez dessus pour rouvrir StudyNook.' },
        { note: 'Pendant une session normale, vous pouvez fermer ou quitter StudyNook à tout moment : fermer le cache dans la zone de notification et le chrono continue, et **Quitter** dans le menu de l’icône ferme StudyNook mais garde la session : rouvrez StudyNook et elle reprend là où vous l’aviez laissée (le temps passé fermé ne compte pas). Utilisez **Terminer la session** quand vous avez fini. Seule une session Iron garde StudyNook ouvert jusqu’à la fin.', kind: 'info' }
      ]
    },
    {
      id: 'focus', icon: 'timer', title: 'Sessions de concentration',
      lead: 'Deux modes de minuteur, un mode strict facultatif et un mode Iron pour les jours où vous avez besoin d’un engagement ferme.',
      blocks: [
        { h: 'Pomodoro et concentration libre' },
        { table: { head: ['Mode', 'Fonctionnement'], rows: [
          ['Pomodoro', 'Des tours de concentration (25 min par défaut) séparés par des pauses courtes, avec une pause longue après un certain nombre de tours. Modifiez les durées dans **Réglages → Minuteur**. Les points sous le décompte sont les tours de la série en cours : chaque tour terminé en remplit un, une pause courte les garde, et ils repartent à vide après la pause longue.'],
          ['Concentration libre', 'Un seul bloc continu. Réglez la durée avec − et +, ou saisissez une durée jusqu’à 599 minutes (9 h 59 min).']
        ] } },
        { h: 'Ambiance' },
        { p: 'Sur la page Concentration, utilisez l’interrupteur de la carte **Ambiance** pour lancer ou arrêter le son. Il joue le dernier son choisi (la pluie au début). Choisir un son le lance aussi. Le curseur de volume apparaît pendant la lecture. La flèche au bout de l’en-tête de la carte la replie (l’interrupteur reste visible), et **Activité récente** se replie de la même façon. StudyNook se souvient de ce que vous avez replié.' },
        { h: 'Pause et arrêt' },
        { ul: [
          '**Pause** arrête le chrono. Le blocage des applis et des sites continue.',
          '**Arrêter la session** termine plus tôt. Les minutes déjà concentrées comptent, mais vous perdez le bonus de fin de tour.',
          '**Passer la pause** démarre directement le tour suivant.',
          '**Absent du PC :** après un moment sans souris ni clavier (Réglages → Minuteur), le minuteur se met en pause tout seul et ces minutes ne comptent pas. Il reprend dès que vous bougez la souris ou appuyez sur une touche. Une notification vous prévient de la pause et indique ce qu’affiche le minuteur : les minutes d’absence sont rendues, donc 0:39 restantes après 2 minutes d’absence deviennent 2:39.'
        ] },
        { h: 'Mode strict' },
        { p: 'En mode strict, arrêter un tour plus tôt ne rapporte aucun XP pour ce tour. Activez-le dans **Réglages → Minuteur**.' },
        { h: 'Sessions Iron' },
        { p: 'Une session Iron est une promesse faite à vous-même. Pendant une concentration Iron :' },
        { ul: [
          'La garde ferme les applis bloquées immédiatement et ne peut pas être mise en pause.',
          'Le blocage des sites ne peut pas être désactivé.',
          'Bloquer d’autres applis ou sites est immédiat. Retirer ou désactiver une appli ou un site bloqué, ou en autoriser un, demande d’abord **Vous êtes sûr ?** (vous pouvez cocher **Ne plus demander**), puis un compte à rebours de 60 secondes. Retirer une appli ou un site autorisé est immédiat.',
          'Le compte à rebours est la même attente de 60 secondes que pour arrêter plus tôt ; vous pouvez réactiver la question dans **Paramètres → Minuteur → Demander avant d’assouplir Iron**.',
          'Arrêter plus tôt demande une attente de 60 secondes et la saisie exacte d’une phrase.',
          'StudyNook ne peut pas être fermé ni quitté avant la fin de la session. S’il est fermé de force, il se rouvre et la session continue.',
          'Liste de blocage ou liste autorisée reste votre choix, pour les applis comme pour les sites.',
          'Si l’extension disparaît, StudyNook ferme le navigateur après environ 90 secondes.'
        ] },
        { note: 'Activer Iron verrouille l’interrupteur pendant le nombre de jours défini dans **Durée du verrouillage Iron** (4 par défaut). Choisissez une durée qui vous convient avant de l’activer.', kind: 'warning' },
        { h: 'Ce qui rapporte de l’XP' },
        { p: 'Chaque minute de concentration rapporte 1 XP, un tour terminé ajoute 10 XP et chaque tâche terminée ajoute 5 XP.' }
      ]
    },
    {
      id: 'apps', icon: 'app-window', title: 'Bloquer des applis',
      lead: 'La garde des applis surveille les programmes ouverts et ferme ceux que vous avez choisi de bloquer.',
      blocks: [
        { h: 'Ajouter des applis' },
        { ul: [
          '**Bibliothèque** : un clic ajoute les distractions courantes avec les bons noms de processus.',
          '**En cours** : liste tous les programmes ouverts pour les bloquer ou les autoriser.',
          '**Par nom** : saisissez un nom et les noms de processus (trouvez-les dans **En cours**).'
        ] },
        { h: 'Supprimer des applis et sites bloqués' },
        { p: 'Ajouter et retirer sont libres en dehors d’Iron : vous pouvez ajouter, retirer, désactiver ou autoriser des applis et des sites à tout moment, même pendant une concentration normale. Quand Iron est actif (concentration Iron ou verrou Iron), bloquer davantage est immédiat, mais retirer ou désactiver une appli ou un site bloqué, ou en autoriser un nouveau, demande une confirmation et une attente de 60 secondes. Une session complète de 2 heures (tous les tours terminés, sans arrêt anticipé) permet de retirer sans attente pendant 30 minutes, mais jamais pendant une concentration Iron.' },
        { h: 'Liste de blocage ou d’autorisation' },
        { table: { head: ['Mode', 'Ce qui est fermé'], rows: [
          ['Liste de blocage', 'Uniquement les applis de votre liste **Bloquées**.'],
          ['Liste d’autorisation', 'Toutes les applis ayant une fenêtre visible qui ne sont **pas** dans votre liste **Autorisées**. Les programmes en arrière-plan ou dans la zone de notification sont laissés tranquilles. Utilisez **Aperçu** pour voir ce qui serait fermé avant de vous y fier.']
        ] } },
        { h: 'Quand une appli bloquée s’ouvre' },
        { ul: [
          '**Avertir puis fermer** : une carte d’avertissement fait un décompte (15 secondes par défaut), puis l’appli se ferme.',
          '**Fermer immédiatement** : l’appli se ferme dès qu’elle est détectée.',
          '**Avertir seulement** : vous recevez un rappel, rien n’est fermé.'
        ] },
        { p: 'Sur la carte d’avertissement, **Garder 5 min** accorde une courte exception à cette appli. Modifiez ces options dans **Réglages → Blocage**.' },
        { h: 'Pause d’urgence' },
        { p: 'Mettez la garde en pause 5, 15 ou 60 minutes depuis la page Applications ou **Réglages → Blocage**. Indisponible pendant une concentration Iron.' },
        { note: 'Les processus système (Explorateur Windows, services système, etc.) ne sont jamais fermés, quelles que soient vos listes. StudyNook ne peut pas non plus fermer un programme lancé en administrateur : la carte d’avertissement le signale et vous le fermez vous-même.', kind: 'info' }
      ]
    },
    {
      id: 'sites', icon: 'globe', title: 'Bloquer des sites',
      lead: 'Le blocage des sites est assuré par l’extension StudyNook, qui suit vos sessions automatiquement une fois associée.',
      blocks: [
        { h: 'Installer l’extension' },
        { ol: [
          'Ouvrez Chrome, Edge ou Brave et allez sur `chrome://extensions`.',
          'Activez le **Mode développeur** (en haut à droite).',
          'Cliquez sur **Charger l’extension non empaquetée** et choisissez le dossier indiqué sur la page **Sites web** (**Copier le chemin** le copie).',
          'Cliquez sur l’icône de l’extension StudyNook, saisissez le code à 6 lettres de la page Sites web et cliquez sur **Associer**.'
        ] },
        { h: 'Listes' },
        { ul: [
          '**Liste de blocage** : les sites de votre liste Bloqués sont bloqués.',
          '**Liste d’autorisation** : pendant la concentration, seuls les sites de votre liste Autorisés s’ouvrent.',
          'Une entrée peut contenir un chemin : `youtube.com/shorts` ne bloque que les Shorts, pas tout YouTube.'
        ] },
        { h: 'Quand le blocage fonctionne' },
        { p: 'Choisissez **Pendant la concentration** ou **Toujours** dans **Réglages → Blocage**. Un site bloqué affiche une page avec le temps restant de votre session.' },
        { h: 'Si l’application est fermée pendant une session' },
        { p: 'L’extension continue de bloquer jusqu’à l’heure où la session se serait terminée : fermer StudyNook ne débloque donc pas les sites.' },
        { note: 'Les navigateurs ne permettent à aucune application de vous empêcher de retirer ou de désactiver une extension. StudyNook vous avertit si l’extension ne répond plus pendant la concentration et, en session Iron, ferme le navigateur.', kind: 'info' }
      ]
    },
    {
      id: 'tasks', icon: 'list-checks', title: 'Tâches et notes',
      lead: 'Gardez la liste de ce que vous devez étudier et reliez-y votre temps de concentration.',
      blocks: [
        { h: 'Tâches' },
        { ul: [
          '**Matière** : choisissez parmi les matières de **Réglages → Général**.',
          '**Temps libre** : indiquez les minutes prévues (5–599). **Utiliser la durée de la tâche** sur la page Concentration lance une concentration libre pour les minutes restantes.',
          '**Pomodoro** : indiquez le nombre de Pomodoros prévus (1–8). Un Pomodoro est une série des tours réglés dans **Réglages → Minuteur** (4 par défaut) : 2 Pomodoros font 8 tours. Si vous changez ce réglage, vos tâches en cours gardent leurs Pomodoros à la nouvelle taille (2 Pomodoros de 6 tours font 12). **Utiliser la durée de la tâche** planifie les tours restants, et les points montrent où vous en êtes dans la série.',
          '**Sources** : joignez ce qui vous sert à étudier (sites web comme des vidéos de cours, fichiers, dossiers et programmes installés) et ouvrez-les en un clic depuis la carte de la tâche. Une page liée reste ouverte pendant la concentration, même si son site est bloqué (pendant Iron, lier une page bloquée demande d’abord l’attente de 60 secondes).'
        ] },
        { p: 'Choisissez une tâche dans la liste **Tâches** de la page Concentration avant de commencer, et la session lui sera comptée. Cocher une tâche demande une confirmation (vous pouvez cocher **Ne plus demander** et réactiver la question dans **Réglages → Général**). Terminer une tâche rapporte 5 XP une seule fois et la supprime.' },
        { h: 'Notes' },
        { p: 'Les notes sont en texte brut et s’enregistrent automatiquement pendant que vous tapez. Elles sont stockées avec le reste de vos données sur cet ordinateur.' },
        { ul: [
          '**Liste des notes** : la colonne de gauche liste vos notes, de la plus récente à la plus ancienne. Utilisez **Rechercher dans les notes** pour en trouver une par son titre ou son texte. L’icône de panneau à côté du titre **Notes** masque la liste pour que la note prenne toute la largeur ; cliquez de nouveau dessus pour la réafficher.',
          '**Sens du texte** : chaque note a son propre réglage **Auto / LTR / RTL**. Auto suit la langue que vous écrivez : les notes en arabe se lisent de droite à gauche, celles en français de gauche à droite. Choisissez LTR ou RTL pour l’imposer.',
          '**PDF** : appuyez sur **Joindre un PDF**, ou déposez des fichiers PDF sur une note, pour garder vos supports de cours avec elle (jusqu’à 20 par note, 50 Mo chacun). Cliquez sur un PDF pour l’ouvrir dans votre lecteur PDF.',
          'Les PDF sont copiés dans le dossier **attachments** de votre dossier de données (**Réglages → Données et confidentialité → Dossier de données**). Les sauvegardes automatiques et **Exporter les données** les incluent : restaurer une sauvegarde remet les PDF de chaque note.'
        ] }
      ]
    },
    {
      id: 'progress', icon: 'chart-column', title: 'Progression',
      lead: 'XP, niveaux, séries, objectif quotidien, compagnon et succès reflètent tous la même chose : le temps passé concentré.',
      blocks: [
        { h: 'Niveaux et séries' },
        { ul: [
          'Chaque niveau demande un peu plus d’XP que le précédent ; la barre de la barre de titre montre votre progression.',
          'Votre série compte les jours consécutifs avec au moins une minute de concentration. Manquer un jour la remet à zéro. Les points en dessous montrent cette semaine, du lundi au dimanche : dorés pour les jours de la série, et une semaine complète met un motif en losanges sur le dimanche. La concentration totale est séparée en temps Normal et Iron (le temps Iron est compté à partir de cette mise à jour ; le temps plus ancien apparaît en Normal).',
          'Définissez un **objectif quotidien** dans **Réglages → Général** pour le suivre sur la page Concentration.'
        ] },
        { h: 'Votre compagnon' },
        { table: { head: ['Stade', 'Concentration totale'], rows: [
          ['Œuf', 'Début'], ['Nouveau-né', '45 min'], ['Chaton', '3 h'], ['Chat studieux', '9 h'], ['Érudit', '20 h'], ['Légende', '40 h']
        ] } },
        { h: 'Succès' },
        { p: 'Il y a 24 succès, de votre première session à une série de 30 jours. Ceux qui sont verrouillés indiquent leur condition sur la page Progression.' }
      ]
    },
    {
      id: 'settings', icon: 'settings', title: 'Référence des réglages',
      lead: 'Chaque réglage est enregistré immédiatement. Voici ce que contrôle chaque section.',
      blocks: [
        { table: { head: ['Section', 'Réglages'], rows: [
          ['Général', 'Langue, lancement avec Windows, votre prénom, nom du compagnon, objectif quotidien, matières.'],
          ['Apparence', 'Thème (Système, Clair, Sombre, Auto) et mini minuteur.'],
          ['Minuteur', 'Durées des tours et des pauses, tours avant une pause longue, démarrage automatique, mode strict, session Iron et durée du verrouillage.'],
          ['Blocage', 'Quand la garde fonctionne, liste de blocage ou d’autorisation, ce qui se passe quand une appli bloquée s’ouvre, délai d’avertissement, fréquence de vérification, quand le blocage des sites fonctionne, pause d’urgence.'],
          ['Notifications', 'Concentration terminée, pause terminée, alertes de blocage.'],
          ['Son', 'Son de notification, fichiers d’ambiance personnalisés.'],
          ['Données et confidentialité', 'Sauvegardes, export, import, dossier des données, réinitialisation.'],
          ['À propos', 'Version, visite guidée, aide.']
        ] } },
        { h: 'Thème' },
        { p: '**Système** suit le réglage clair ou sombre de Windows. **Auto** est sombre de 19 h à 7 h et clair pendant la journée. Toute l’application, mini minuteur et carte d’avertissement compris, change en même temps.' }
      ]
    },
    {
      id: 'data', icon: 'database', title: 'Données et confidentialité',
      lead: 'StudyNook n’a pas de compte et n’ouvre aucune connexion Internet de lui-même. Toutes les données restent dans un dossier de votre ordinateur.',
      blocks: [
        { h: 'Fichiers' },
        { table: { head: ['Fichier', 'Contenu'], rows: [
          ['`data.json`', 'Vos réglages, tâches, notes, listes et votre progression.'],
          ['`session.json`', 'La session en cours, pour pouvoir la reprendre après un plantage.'],
          ['`session.seal`', 'Une copie protégée et chiffrée de la session en cours. Elle ne peut être ni lue ni modifiée, et elle l\'emporte si `session.json` a été modifié ou supprimé.'],
          ['`backups/`', 'Une sauvegarde automatique par jour (un .zip avec vos données et les PDF de vos notes) ; les 7 dernières sont conservées.'],
          ['`lifecycle.log`', 'Quand l’application a démarré, s’est fermée ou a redémarré, pour le dépannage.']
        ] } },
        { p: 'Ouvrez le dossier depuis **Réglages → Données et confidentialité → Ouvrir le dossier**.' },
        { h: 'Export et import' },
        { p: '**Exporter** enregistre tout dans un seul fichier .zip : vos données en JSON et les PDF de vos notes tels quels, sans le secret d’association de l’extension. **Importer** remplace vos données par un .zip issu de **Exporter** ou du dossier **backups**, et remet chaque PDF sur sa note ; un fichier .json d’une version précédente s’importe toujours. L’import et la réinitialisation sont indisponibles pendant une session, et tant que le mode Iron protège vos données (verrou Iron ou listes protégées).' },
        { h: 'Reprise automatique' },
        { p: 'Pendant une session Iron, si StudyNook est fermé ou plante, un petit assistant en arrière-plan le rouvre et la session reprend là où elle s’était arrêtée. Une session normale n’est jamais rouverte pour vous : rouvrez StudyNook et la session reprend (le temps où il était fermé ne compte pas). Arrêter une session normalement arrête l’assistant.' },
        { h: 'L’extension' },
        { p: 'L’extension communique uniquement avec StudyNook sur votre propre ordinateur (`127.0.0.1`, port 47470), protégée par le code d’association.' }
      ]
    },
    {
      id: 'trouble', icon: 'wrench', title: 'Dépannage',
      lead: 'Solutions aux problèmes les plus courants.',
      blocks: [
        { h: 'L’extension indique « non connectée »' },
        { ul: [
          'Vérifiez que StudyNook est ouvert.',
          'Vérifiez que le code de la page Sites web correspond à celui saisi dans l’extension.',
          'Utilisez **Vérifier l’extension** sur la page Sites web : vous saurez si elle est connectée, installée, désactivée, absente, chargée depuis un autre dossier ou pas à jour. Une copie pas à jour est aussi signalée sur la page Sites web : supprimez-la dans chrome://extensions et chargez le dossier indiqué.',
          'Chargez l’extension depuis le dossier indiqué sur la page Sites web, pas depuis une ancienne copie.'
        ] },
        { h: '« Erreur de liaison » ou « port 47470 occupé »' },
        { p: 'Un autre programme, ou une autre copie de StudyNook, utilise ce port. Quittez les autres copies et redémarrez StudyNook.' },
        { h: 'La fenêtre du minuteur a disparu' },
        { p: 'StudyNook est dans la barre des tâches. Cliquez sur son icône ou sur le mini minuteur.' },
        { h: 'Pas de son' },
        { p: 'Cliquez une fois n’importe où dans la fenêtre, puis choisissez de nouveau une ambiance. Vérifiez **Réglages → Son**.' },
        { h: 'L’application s’est fermée de façon inattendue' },
        { p: 'Rouvrez-la : votre session continue. Le fichier `lifecycle.log` du dossier des données indique ce qui s’est passé.' },
        { h: 'Le mode liste d’autorisation a fermé un programme utile' },
        { p: 'Ajoutez-le dans **Applications → Autorisées**, ou utilisez **Aperçu** pour voir ce que ce mode fermerait avant de commencer une session.' }
      ]
    }
  ];
})(typeof self !== 'undefined' ? self : this);
