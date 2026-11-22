(function(root){
 'use strict';
 const options=['ja','en','es','pt-BR','zh-Hans','fr','de','ko','ru','it','zh-Hant','id','tr','vi','th'];
 function resolve(value){
  if(typeof value!=='string')return null;
  const [base,...subtags]=value.trim().toLowerCase().replaceAll('_','-').split('-');
  if(base==='zh'){
   const extension=subtags.findIndex(tag=>tag.length===1);
   const languageSubtags=extension<0?subtags:subtags.slice(0,extension);
   const script=languageSubtags.find(tag=>tag==='hans'||tag==='hant');
   if(script)return script==='hant'?'zh-Hant':'zh-Hans';
   return languageSubtags.some(tag=>['tw','hk','mo'].includes(tag))?'zh-Hant':'zh-Hans';
  }
  if(base==='pt')return 'pt-BR';
  return options.includes(base)?base:null;
 }
 function choose(saved,browser=[],singular){
  const preferences=[...browser,singular].filter(value=>typeof value==='string'&&value.trim());
  return resolve(saved)||preferences.map(resolve).find(Boolean)||(preferences.length?'en':'ja');
 }
 function stored(){try{return localStorage.getItem('songen_language')}catch(_){return null}}
 let language=choose(stored(),root.navigator?.languages||[],root.navigator?.language);
 function t(key,values={}){const text=root.SongenMessages?.[language]?.[key]??root.SongenMessages?.en?.[key]??root.SongenMessages?.ja?.[key]??key;return text.replace(/\{(p\d+)\}/g,(_,k)=>String(values[k]??''));}
 function apply(){
  document.documentElement.lang=language;
  document.querySelectorAll('[data-i18n]').forEach(el=>{if(!el.dataset.dynamic)el.textContent=t(el.dataset.i18n)});
  for(const attr of ['placeholder','aria-label'])document.querySelectorAll(`[data-i18n-${attr}]`).forEach(el=>el.setAttribute(attr,t(el.getAttribute(`data-i18n-${attr}`))));
 }
 function set(value){if(!options.includes(value))return;language=value;try{localStorage.setItem('songen_language',value)}catch(_){}apply();document.dispatchEvent(new Event('songenlanguagechange'));}
 root.SongenI18n={t,apply,set,resolve,options,get language(){return language}};
})(globalThis);
