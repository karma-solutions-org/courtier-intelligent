# D-07 — La session est liée à l'`auth_time` du jeton ; une collision la ferme

- **Date :** 2026-12-15
- **Statut :** En place
- **S'applique à :** backend, front, extension

**Décision :** un compte n'est ouvert que sur un appareil à la fois. Les règles Firestore et les functions n'acceptent que le jeton dont l'`auth_time` est celui de la session (`ci_members/{uid}.session.authTime`, posé par `sessions-ouvrir`). Pas de claim de session. Quand `sessions-ouvrir` refuse un appareil dont le jeton a le même `auth_time` que la session active (deux connexions dans la même seconde), il ferme cette session : aucun des deux jetons ne passe plus, et le titulaire se reconnecte avec un `auth_time` qu'il est seul à avoir.

**Pourquoi :** le jeton Firebase ne porte rien de propre à l'appareil, sauf son heure de connexion. Un claim est posé sur le compte : tout appareil qui rafraîchit son jeton le reçoit, il ne distingue donc pas deux appareils (l'ancien claim `ci_session_id` a été retiré pour cette raison). `auth_time` est compté en secondes : deux connexions dans la même seconde le partagent, d'où la fermeture sur collision, qui ne coûte une reconnexion au titulaire que dans ce cas déjà suspect. Risque accepté : un client modifié, qui aurait le mot de passe, se connecterait dans la même seconde que le titulaire et n'appellerait jamais `sessions-ouvrir` ; le serveur ne peut pas le voir. Détail : karma-solutions-org/courtier-intelligent-back#19 et #20.
