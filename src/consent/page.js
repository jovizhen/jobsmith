(function () {
  const root = document.getElementById("consent-root");
  let message = "";

  async function render() {
    const granted = await Hirember.hasConsent();
    const status = Hirember.renderConsent(root, {
      granted,
      onAgree: () => {
        message = "Hirember is on. Open a job posting to get started. You can close this tab.";
        render();
      },
      onDecline: (text) => {
        message = text;
        render();
      },
    });
    status.textContent = message;
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[Hirember.CONSENT_KEY]) {
      window.setTimeout(render, 0);
    }
  });

  render();
})();
