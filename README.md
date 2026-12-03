# Secret Santa 2026

## Essayer sur le Mac

Ouvrir `docs/index.html` dans le Finder. Saisir un prénom fictif, ajouter une contribution, puis recharger la page pour vérifier que les deux réapparaissent dans le même navigateur. Si le navigateur empêche la sauvegarde pour les fichiers locaux, lancer depuis ce dossier `python3 -m http.server 8765 --bind 127.0.0.1 --directory docs` et ouvrir <http://127.0.0.1:8765>.

Le bouton **Gérer les essais**, en bas de page, ouvre la liste locale. On peut renommer un participant, modifier ou supprimer ses contributions, ou effacer toutes les saisies d’essai. Les données sont enregistrées par le navigateur. Ouvrir toujours le même fichier ou la même adresse pour les retrouver.

Pour changer le titre, la date ou l’adresse affichée, éditer `docs/index.html`. La présentation se trouve dans `docs/style.css`.

## Mentions mises en évidence dans les récapitulatifs

- **Rouge**. Végé, végétarien, végétarienne, végétarisme, végétalien, végétalienne, végétalisme, végan, végane, véganisme, veganism, vegetarian, sans viande, sans produit d’origine animale et 100 % végétal.
- **Bleu**. Sans gluten, sans aucun gluten, sans trace de gluten, sans aucune trace de gluten, exempt ou dépourvu de gluten, ne contient pas de gluten, zéro ou 0 % de gluten, gluten-free, gluten free, glutenfree, no gluten, without gluten et free from gluten.

La détection accepte les majuscules, les accents facultatifs et les variantes usuelles de genre et de nombre. Les formulations comme « non végan », « pas garanti sans gluten » et « sans gluten ? » restent en texte ordinaire.

## Liste commune avec Firebase

GitHub Pages héberge la page et Cloud Firestore conserve les prénoms et contributions. Les visiteurs peuvent consulter le tableau et ajouter des données. Dans la [console Firebase](https://console.firebase.google.com/), les collections `participants` et `contributions` permettent de corriger ou de supprimer les données partagées. Pour retirer un participant et ses apports, supprimer ses contributions puis son document dans `participants`.

Dans **Récap par personne**, **Modifier** ouvre les actions par article. Les nouveaux apports sont modifiables depuis le navigateur qui les a ajoutés. Les anciens apports restent modifiables dans la console Firebase. Le mode essai permet de modifier et de supprimer tous les apports du navigateur.

1. Créer la base Firestore `(default)` en mode production et enregistrer une application Web.
2. Dans **Authentication → Mode de connexion**, activer **Anonyme**. Dans **Firestore → Règles**, publier le contenu de `firestore.rules`.
3. Renseigner la configuration publique de l’application Web dans `docs/config.js`. GitHub Pages publie la branche `main` depuis `/docs`.
4. Tester une inscription et une contribution sur deux appareils ou dans deux sessions de navigation. Les deux tableaux se synchronisent pendant qu’ils sont ouverts. Les anciens essais du navigateur restent dans leur liste locale.

Le [mode essai](https://linaturgan.github.io/Secret-Santa-2026/?essai=1) utilise une liste séparée. Le bouton **Gérer les essais** permet d’y effacer les saisies de ce navigateur.

## Utiliser le Worker Cloudflare à la place de Firebase

Retirer la configuration Firebase de `docs/config.js` pour activer l’API du Worker. La page affiche les prénoms et les contributions publiés aux visiteurs. Le choix du prénom fonctionne sans compte individuel.

1. Le dépôt distant `origin` est configuré en SSH sur `git@github.com:linaturgan/Secret-Santa-2026.git`. Pour le domaine GitHub Pages par défaut, l’origine à renseigner est `https://linaturgan.github.io`.
2. Avec Node.js et un compte Cloudflare, créer la base depuis le dossier `api` et copier la configuration d’exemple.

   ```sh
   npx wrangler login
   npx wrangler d1 create secret-santa-2026
   cp wrangler.example.toml wrangler.toml
   ```

3. Renseigner `database_id` avec l’identifiant retourné et `SITE_ORIGIN` avec l’origine du site dans `api/wrangler.toml`. Puis, toujours depuis `api`, préparer la base et publier l’API.

   ```sh
   npx wrangler d1 migrations apply secret-santa-2026 --remote
   npx wrangler deploy
   ```

4. Copier l’URL HTTPS du Worker dans `docs/config.js`. Depuis le dossier du projet, enregistrer le premier commit et envoyer la branche `main`.

   ```sh
   git add .gitignore README.md api docs
   git commit -m "Créer la page Secret Santa 2026"
   git push -u origin main
   ```

   Dans **Settings → Pages**, sélectionner **Deploy from a branch**, puis `main` et `/docs`.
5. Ouvrir la page publiée dans deux navigateurs et vérifier qu’une inscription faite dans l’un apparaît dans l’autre après rechargement.

[Configuration de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-a-github-pages-site) · [Prise en main de Cloudflare D1](https://developers.cloudflare.com/d1/get-started/)
