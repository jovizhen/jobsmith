(function (root) {
  const SECTIONS = [
    {
      title: "What Jobsmith reads",
      body:
        "When you open a web page, Jobsmith reads its address and content on your device. It looks for job postings and checks the page against the jobs you have saved. On job pages it also reads the name of a selected or displayed document, such as a resume. It never reads the contents of your files.",
    },
    {
      title: "What Jobsmith saves",
      body:
        "A job is saved only when you click \"Mark as applied\" or \"Save for later\". A record holds the page address, company, job title, a short excerpt of the description, and the date. Applications can also hold a resume file name and your notes. Jobsmith does not keep a history of other pages you visit.",
    },
    {
      title: "How it is used",
      body:
        "Only to show your application history and saved jobs, and to warn you about possible duplicate applications.",
    },
    {
      title: "Where it stays",
      body:
        "Records stay in this browser. Jobsmith has no account, server, or analytics, and sends nothing to the developer or anyone else. If you dismiss a message on a page, a temporary flag with that page's address (and file name, for a resume prompt) is kept in the site's session storage until the tab closes. The website can see that flag and the messages Jobsmith shows on its pages.",
    },
    {
      title: "Your control",
      body:
        "You can turn Jobsmith off at any time from the Privacy link in the popup. Removing the extension deletes all of its data.",
    },
  ];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function renderConsent(container, options) {
    const opts = options || {};
    container.textContent = "";
    const box = el("section", "consent");
    box.setAttribute("aria-labelledby", "consent-title");
    const heading = el("h2", "consent-title", "Before Jobsmith starts");
    heading.id = "consent-title";
    box.appendChild(heading);
    box.appendChild(
      el("p", "consent-lead", "Jobsmith needs your permission to read web pages so it can track your job applications. Here is what it does.")
    );
    for (const section of SECTIONS) {
      box.appendChild(el("h3", "", section.title));
      box.appendChild(el("p", "", section.body));
    }
    const actions = el("div", "consent-actions");
    const status = el("p", "consent-status");
    status.setAttribute("role", "status");

    const agree = el("button", "consent-agree", opts.granted ? "Keep Jobsmith on" : "Agree and turn on");
    agree.type = "button";
    agree.id = "consent-agree";
    agree.addEventListener("click", async () => {
      if (!opts.granted) await root.Jobsmith.setConsent(true);
      if (opts.onAgree) opts.onAgree();
    });

    const decline = el("button", "consent-decline", opts.granted ? "Turn off" : "No thanks");
    decline.type = "button";
    decline.id = "consent-decline";
    decline.addEventListener("click", async () => {
      await root.Jobsmith.setConsent(false);
      status.textContent = opts.granted
        ? "Jobsmith is off and no longer reads web pages. Your saved records stay in this browser."
        : "Jobsmith is off and will not read any web pages. You can turn it on later from the Jobsmith icon.";
      if (opts.onDecline) opts.onDecline(status.textContent);
    });

    actions.appendChild(agree);
    actions.appendChild(decline);
    box.appendChild(actions);
    box.appendChild(status);
    container.appendChild(box);
    return status;
  }

  root.Jobsmith = Object.assign(root.Jobsmith || {}, { renderConsent });
})(typeof globalThis !== "undefined" ? globalThis : this);
