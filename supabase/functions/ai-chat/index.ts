import { OpenAI } from 'openai'

const client = new OpenAI()

const response = client.chat.completions.create({
  model:'gpt-4o-mini',
  messages:[
    { role: 'system', content: 'Youre an assistant at TK-Collections, a place for sellig clothes and more other fashion outfits.'},
    { role:'user' , content:'How are you am called Juma'}
  ]
})


/* To invoke locally:

  1. Run `supabase start` (see: https://supabase.com/docs/reference/cli/supabase-start)
  2. Make an HTTP request:

  curl -i --location --request POST 'http://127.0.0.1:54321/functions/v1/ai-chat' \
    --header 'apiKey: sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH' \
    --data '{"name":"Functions"}'

*/
