  /* ---- Init ---- */
  enhanceRichTextareas(document);
  refreshTourCta();
  $('#newConnectionBtn').addEventListener('click', openWizard);
  $('#emptyCta').addEventListener('click', openWizard);
  bootstrapAuth();
})();
