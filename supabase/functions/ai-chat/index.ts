import { OpenAI } from 'npm:openai'
import { createClient } from 'npm:@supabase/supabase-js'

type Message = {
  message: string
}

// export function OpenAIChat( message :Message){
const client = new OpenAI({
  apiKey: Deno.env.get("OPENAI_API_KEY")
})

const supabase = createClient( 
  Deno.env.get('SUPABASE_URL'), 
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'

));

const tools = [
  {
    type:"function" as const, // TypeScript infers: { type: "function" }
    function: {
      name:"search_products",
      descriptiom: "Search products by keyword category, collection, name, max_price",
      parameters:{
        type:"object",
        query:{ type: "string", description:"Search by name  or keyword say: 'hoodie', 'tee', 'jeans', 'dress' " },
        collection:{ 
          type: "number",
          enum:['Men', 'Women', 'Unisex'],
          description:"Search by target collection."
         },
        category:{ type: "string", description:"Filter by category such as 'Trending', 'Popular', 'Top Selling', or 'New'" },
      }
    }
}

]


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

  try {
    const { prompt, messages } = await req.json();

    const pastMessages = (messages ?? []).map((msg:{ sender:string, message:string }) =>({
        role:`${ (msg.sender == 'user') ? 'user': 'assistant' }`,
        content:`${ msg.sender == 'user' ? msg.message : msg.message }`
    })
  )

    const response = await client.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: 'Youre an assistant at TK-Collections, a place for sellig clothes and more other fashion outfits.' },
        ...pastMessages,
        { role: 'user', content: prompt }
      ],
      tools:tools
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
