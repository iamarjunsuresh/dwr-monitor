let panelWindow = null;
const pending = [];

chrome.devtools.panels.create("DWR Monitor🔎", "", "dwrpanel.html", (panel) => {
  panel.onShown.addListener((win) => {
    panelWindow = win;
    // flush calls that arrived before the panel was first opened
    while (pending.length) panelWindow.postMessage(pending.shift(), '*');
  });
  panel.onHidden.addListener(() => { panelWindow = null; });
});

chrome.devtools.network.onRequestFinished.addListener((entry) => {
  
  if (entry.request.url.indexOf(".dwr")===-1){ 
    return;
  }
  entry.getContent((body) => {
    const msg = {
      type: 'dwr-call',
      url: entry.request.url,
      requestBody: entry.request.postData?.text ?? '',
      body: body ?? '',
    };
    if (panelWindow){
        console.log("posted",msg);
      panelWindow.postMessage(msg, '*');

    }
    else pending.push(msg);
  });
});
