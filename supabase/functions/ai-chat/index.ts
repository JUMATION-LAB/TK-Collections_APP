import { OpenAI } from 'npm:openai'

type Message = {
  message: string
}

// export function OpenAIChat( message :Message){

console.log("Before OpenAI response.")
const client = new OpenAI({
  apiKey: Deno.env.get("OPENAI_API_KEY")
})

Deno.serve(async (req) => {
  // Handle CORS preflight requests (needed if calling from a browser frontend)
    console.log("After OpenAI response.")

  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      },
    });
  }

  const [ pastMessages, setPastMessages ]= useState([]);
  try {
    const { prompt, messages } = await req.json();
    messages.forEach(msg => {
      message = {
        role:`${ msg.sender == 'user' ? 'user': 'assistant' }`,
        content:`${ msg.sender == 'user' ? msg.message : msg.message }`
      }
      setPastMessages([ ...message ])
    });

    const response = await client.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        ...pastMessages,
        { role: 'system', content: 'Youre an assistant at TK-Collections, a place for sellig clothes and more other fashion outfits.' },
        
        { role: 'user', content: prompt }
      ]
    })

    return new Response(
      JSON.stringify({ 
        
        reply: response.choices[0].message.content 
      }),
      {
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      }
    );

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
    });
    
  }
});


/* To invoke locally:

  1. Run `supabase start` (see: https://supabase.com/docs/reference/cli/supabase-start)
  2. Make an HTTP request:

  curl -i --location --request POST 'http://127.0.0.1:54321/functions/v1/ai-chat' \
    --header 'apiKey: sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH' \
    --data '{"name":"Functions"}'

*/
