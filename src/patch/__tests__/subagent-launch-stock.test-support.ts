// oxlint-disable no-template-curly-in-string
export const STOCK_DROID_RUN =
  'async function hGe({' +
  'name:e,sessionTags:t,builtIns:o,abortSignal:i,allowRouterModels:s=!0}){' +
  'let a=(await mX(t)).find((w)=>w.metadata.name===e),c=a||!o?void 0:Ive(e,t),d=a??(c&&re(c));' +
  'if(!d)return;' +
  'let g=s?cC():Tde(),l=(w)=>Ra.validateModel(w,g).valid,p=d.metadata.model,S=E().resolveModelWithFallback(p,l),v=Ra.resolveLatestModel(S,g)||"inherit",C=p&&S&&S!=="inherit"&&!l(S)?$e({' +
  'droid:e,model:p,fallback:S===p?void 0:S}):void 0,b=()=>Ra.expandTools({' +
  'tools:d.metadata.tools,model:v}),y=b();if(y.errors.length>0){' +
  'let w=Hd()?.whenStartupSettles();if(w)await pd(w,i).catch(()=>{throw new ae}),y=b();' +
  'if(y.errors.length>0){let I=y.errors.join(" ");return{llmError:`Droid ${e}' +
  ' cannot run because its saved tools selection does not resolve: ${I}' +
  '`,userError:`Droid "${e}" cannot run: ${I}`}}}' +
  'let h=Ra.usesReadOnlyPolicy(d.metadata.tools);return{droid:d,...c&&{builtIn:c}' +
  ',model:v,...v!=="inherit"&&d.metadata.reasoningEffort!==void 0&&{' +
  'reasoningEffort:d.metadata.reasoningEffort}' +
  ',...d.metadata.tools!==void 0&&y.resolved.length>0&&{scopedTools:y.resolved}' +
  ',readOnly:h,deniedToolIds:h?[...jv,...kge]:[],...C&&{modelRefusal:C},...p&&S!==p&&!C&&{' +
  'replacedPinnedModel:p}}}';

export const STOCK_MODEL_SELECTION =
  'static resolveSubagentModelSelection({' +
  'requestedComplexity:t,droidRun:o,dependencies:l,ownerFusionActive:d}){let c=()=>{' +
  'let b=l?.sessionExecutionContext?void 0:T().getInheritableActiveModelSelection(),C=b?.modelId??l?.topLevelModel?.id;' +
  'if(!C)return{};return{' +
  'modelId:C,reasoningEffort:b?.reasoningEffort??l?.topLevelModel?.reasoningEffort}};' +
  'if(!o.builtIn)return o.model!=="inherit"?{' +
  'modelId:o.model,reasoningEffort:o.reasoningEffort}:c();' +
  'if(o.builtIn.defaultComplexity===void 0)return c();let m=t??o.builtIn.defaultComplexity;' +
  'if(d)return{...$yt(m),complexity:m};let p=c(),y=E();' +
  'if(y.hasExplicitSubagentModelForComplexity(m)){' +
  'let b=y.getSubagentModelForComplexity(m),C=p.modelId===b&&p.reasoningEffort!==void 0&&!y.hasSubagentReasoningEffortOverrideForComplexity(m);' +
  'return{' +
  'modelId:b,reasoningEffort:C?p.reasoningEffort:y.getSubagentReasoningEffortForComplexity(m),complexity:m}' +
  '}return{...p,reasoningEffort:p.modelId?H9e({' +
  'modelId:p.modelId,complexity:m,inherited:p.reasoningEffort}):void 0,complexity:m}}';

export const STOCK_LAUNCH =
  'let{subagent_type:m,description:p,prompt:y,image_paths:b}' +
  '=t,C=o?.sessionExecutionContext?.sessionTags??T().getCurrentSessionTags(),I=await hGe({' +
  'name:m,sessionTags:C,builtIns:!0,abortSignal:o?.abortSignal});if(!I)return null;' +
  'if("llmError"in I)return I;let{' +
  'droid:k,scopedTools:x,readOnly:_,modelRefusal:v,replacedPinnedModel:D}=I,{' +
  'modelId:G,reasoningEffort:H,complexity:j}=Ke.resolveSubagentModelSelection({' +
  'requestedComplexity:t.complexity,droidRun:I,dependencies:o,ownerFusionActive:l}' +
  '),W=T(),M=o?.sessionExecutionContext,V=M?.isSpecMode??W.isSpecMode(),N=Ke.resolveSubagentAutonomyLevel(o,_)';
