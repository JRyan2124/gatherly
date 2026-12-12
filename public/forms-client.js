for(const field of document.querySelectorAll('[data-depends]')){
  const form=field.closest('form'),name='q'+field.dataset.depends;
  const refresh=()=>{
    const answer=[...form.elements].find(x=>x.name===name&&x.checked&&!x.disabled);
    const hidden=answer?.value!==field.dataset.equals;
    field.hidden=hidden;
    field.disabled=hidden;
  };
  form.addEventListener('change',refresh);
  refresh();
}
