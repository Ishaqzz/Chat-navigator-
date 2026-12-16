(() => {
  const candidates = {
    chatGptConversationRole: '[data-conversation-role="user"]',
    chatGptBubble: '[data-user-message-bubble="true"]',
    chatGptTranscriptKey: '[data-transcript-key^="user-message-"]',
    chatGptRole: '[data-message-author-role="user"]',
    geminiUserQuery: "user-query",
    messageRoleUser: '[data-message-role="user"]',
    authorRoleUser: '[data-message-author-role="user"]'
  };

  const result = {
    capturedAt: new Date().toISOString(),
    hostname: location.hostname,
    hrefType: location.protocol === "https:" ? "https" : location.protocol,
    mainCount: document.querySelectorAll("main").length,
    candidates: {},
    commonContainers: {
      main: Array.from(document.querySelectorAll("main")).slice(0, 5).map(describeElement),
      conversationData: Array.from(document.querySelectorAll('[data-testid*="conversation"], [data-testid*="conversation-turn"]')).slice(0, 10).map(describeElement)
    },
    likelyScrollableElements: getScrollableElements()
  };

  for (const [name, selector] of Object.entries(candidates)) {
    const elements = Array.from(document.querySelectorAll(selector)).slice(0, 5);
    result.candidates[name] = {
      count: document.querySelectorAll(selector).length,
      samples: elements.map(describeElement)
    };
  }

  console.log("Chat Prompt Navigator DOM probe");
  console.log(JSON.stringify(result, null, 2));

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(JSON.stringify(result, null, 2)).then(() => {
      console.log("JSON copied to clipboard. Save it as research/<hostname>.json");
    }).catch(() => {
      console.log("Clipboard copy failed. Copy the JSON printed above.");
    });
  }

  function describeElement(element) {
    return {
      tag: element.tagName.toLowerCase(),
      id: element.id || null,
      className: typeof element.className === "string" ? element.className.slice(0, 200) : null,
      testId: element.getAttribute("data-testid"),
      role: element.getAttribute("role"),
      messageRole: element.getAttribute("data-message-author-role") || element.getAttribute("data-message-role"),
      dataAttributes: Array.from(element.attributes)
        .filter((attribute) => attribute.name.startsWith("data-"))
        .slice(0, 15)
        .map((attribute) => [attribute.name, attribute.value.slice(0, 120)])
    };
  }

  function getScrollableElements() {
    return Array.from(document.querySelectorAll("main, [role='main'], [data-testid*='conversation'], [class*='conversation'], [class*='chat']"))
      .filter((element) => {
        const style = getComputedStyle(element);
        return style.overflowY === "auto" || style.overflowY === "scroll" || element.scrollHeight > element.clientHeight + 100;
      })
      .slice(0, 10)
      .map(describeElement);
  }

  return result;
})();
