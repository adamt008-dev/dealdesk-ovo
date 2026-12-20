'use strict';
// Tiny local text classifier. Training phrases only. No evaluation examples or inbox state.
(function(root) {
  function currentText(body){return body.split(/(?:^|\n)(?:\s*>|\s*On [^\n]*wrote:|\s*-+\s*Original Message\s*-+)/i)[0];}
  const seeds={
    offer:['Budget approved for a paid collaboration','We can pay a flat fee for content','Our offer covers a reel and creator compensation','Sponsored video with a fixed creator fee','We have a paid partnership proposal for your channel','We will pay for the sponsored post'],
    inquiry:['What are your rates for TikTok','Can you send pricing and a media kit','What would you charge for a reel','Please share your rate card','How much does a sponsored video cost','Interested in working together what is your availability'],
    gift:['Can we send over a free sample','We are offering gifted product only','PR package without a posting obligation','Complimentary gift with no post required','Seeding products to creators this season','Unpaid gifting for creators'],
    spam:['Shop our seasonal sale now','Unsubscribe from this newsletter','Save today with a discount code','Click to shop clearance deals','Limited time coupon for subscribers','Last chance to buy and save'],
    suspicious:['Pay an upfront fee to receive payment','Provide your password to activate sponsorship','Send a verification code to unlock payment','Transfer a deposit to claim the deal','Shipping fee required before sponsorship','Buy a gift card to verify your account']
  };
  function tokens(s){
    return (s.toLowerCase().match(/[a-z]{3,}/g)||[]).filter(x=>!['the','and','for','your','can','our','this','you','are','with','from','would','have','what','how','will'].includes(x));
  }
  const vocab=new Set(), stats=Object.entries(seeds).map(([kind,lines])=>{
    const counts=new Map(), words=lines.flatMap(tokens);
    for(const w of words){vocab.add(w);counts.set(w,(counts.get(w)||0)+1)}
    return {kind,counts,n:words.length};
  });
  function infer(text){
    const words=tokens(text).filter(w=>vocab.has(w));
    const ranked=stats.map(({kind,counts,n})=>({kind,score:words.reduce((s,w)=>s+Math.log(((counts.get(w)||0)+1)/(n+vocab.size)),0)})).sort((a,b)=>b.score-a.score);
    const gap=ranked[0].score-ranked[1].score;
    return {kind:new Set(words).size<2||gap<0.45?'unknown':ranked[0].kind,matchedWords:words.length,margin:+gap.toFixed(3)};
  }
  if(typeof module!=='undefined'&&module.exports) module.exports={infer,currentText};
  else root.DealDeskIntent={infer,currentText};
})(globalThis);
