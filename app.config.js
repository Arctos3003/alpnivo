// Der Pfad der Web-App ist der Name des Repos. GitHub Actions setzt ihn beim Bauen ein.
module.exports = ({ config }) => ({ ...config, experiments: { baseUrl: process.env.WEB_PATH || '/alpnivo' } });
