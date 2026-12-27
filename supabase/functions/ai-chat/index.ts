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
        properties:{
          query:{ type: "string", description:"Search by name  or keyword say: 'hoodie', 'tee', 'jeans', 'dress' " },
          collection:{ 
            type: "string",
            enum:['Men', 'Women', 'Unisex'],
            description:"Search by target collection."
          },
          category:{ type: "string", description:"Filter by category such as 'Trending', 'Popular', 'Top Selling', or 'New'" },
        }
      }
    }
}
]

const searchProducts = async (args:{ query?:'string', collection?:'string', category?:'string' })=>{
  let dbQuery = supabase.from('commerce_products').select('name, descriptor, category, collection, price_ugx, sale_price_ugx, variants').eq('active', true);

  if(args.query) dbQuery = dbQuery.ilike(`%${args.query}%`);
  if(args.collection) dbQuery = dbQuery.ilike(`%${args.collection}%`);
  if(args.category) dbQuery = dbQuery.ilike(`%${args.category}%`);

  const { data, error } = await dbQuery.limit(10); 
  if (error) return error ;

  return data;
}



Deno.serve(async (req) => {
  // Handle CORS preflight requests (needed if calling from a browser frontend)
    console.log("Inside Deno.")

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
    console.log("messages from json", messages )
    let pastMessages = []

    pastMessages.push({ role: 'system', content:  'Youre an assistant at TK-Collections, a place for sellig clothes and more other fashion outfits.You can extract keywords for the function calls. Only call tools where necessary and never estimate values you dont know, you can ask for clarity. '
        })

    pastMessages = (messages ?? []).map((msg:{ sender:string, message:string }) =>({
        role:`${ (msg.sender == 'user') ? 'user': 'assistant' }`,
        content:`${ msg.sender == 'user' ? msg.message : msg.message }`
    })
  )

    pastMessages.push({ role: 'user', content: prompt })

    const response = await client.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'system', content:  'Youre an assistant at TK-Collections, a place for sellig clothes and more other fashion outfits.You can extract keywords for the function calls. Only call tools where necessary and never estimate values you dont know, you can ask for clarity. '
        },
        ...pastMessages
        ]
      ,
      tools:tools
    })
    // pastMessages.push({
    //     id:response.choices[0].message.tool_calls[0].id,  
    //     role:'tool',
    //     content:args
    //      })

    console.log("Prompt" ,prompt)

    if(response.choices[0].finish_reason === "tool_calls"){
      
      console.log("Inside if")
      const toolCalls = response.choices[0].message.tool_calls;
      console.log("Tool Calls", toolCalls)

      //We loop through the all the tool_calls to prevent the 400 error
      for( const toolCall of toolCalls ?? [] ){
        console.log("Inside loop")
        const functionData = toolCall.function;
        const args = functionData.arguments;
        console.log("Arguments", functionData.arguments)
        
        pastMessages.push({
          role:'assistant',
          tool_calls:response.choices[0].message.tool_calls
        })

        let products = [];

        if( functionData.name === "search_products" ) {
            products = await searchProducts(args);
            console.log("Products :", products);
        }

        pastMessages.push({
              role:'tool',
              tool_call_id:response.choices[0].message.tool_calls[0].id,
              content:JSON.stringify(products)
           })
           console.log("pastMessages", pastMessages)
      }

      pastMessages.push({ role: 'user', content: prompt })
      
      const finalResponse = await client.chat.completions.create({
        model:'gpt-4o-mini',
        messages: pastMessages,
        tools:tools,
        tool_choice:'auto'
    })

      console.log("Final response",finalResponse.choices[0].message.content)
    return new Response(
      JSON.stringify({ 
        reply: finalResponse.choices[0].message.content 
        // reply: "Tools are called" 
      }),
      {
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      }
    );

    } 

   if(response.choices[0].finish_reason !== "tool_calls"){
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
    }


    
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

// With the tool calls
Am in tool logs {
  id: "chatcmpl-EzlKmegtVzIlPZTnznsMObXLtLZe3",
  object: "chat.completion",
  created: 1798388668,
  model: "gpt-4o-mini-2024-07-18",
  choices: [
    {
      index: 0,
      message: {
        role: "assistant",
        content: null,
        tool_calls: [ 
          { id: "call_LkVenLDh7UpjfNbz7d5fZ6dC", 
            type: "function", 
            function: { 
              name: "search_products", 
              arguments: "{}" 
            } 
          } 
         ],
        refusal: null,
        annotations: []
      },
      logprobs: null,
      finish_reason: "tool_calls"
    }
  ],
  usage: {
    prompt_tokens: 86,
    completion_tokens: 10,
    total_tokens: 96,
    prompt_tokens_details: { cached_tokens: 0, audio_tokens: 0 },
    completion_tokens_details: {
      reasoning_tokens: 0,
      audio_tokens: 0,
      accepted_prediction_tokens: 0,
      rejected_prediction_tokens: 0
    }
  },
  service_tier: "default",
  system_fingerprint: "fp_45749412ab"
}


/// No tool calls 
Am in tool logs {
  id: "chatcmpl-EzlOUqao5sbJ8dATdZg8Czt2dHzHJ",
  object: "chat.completion",
  created: 1798388898,
  model: "gpt-4o-mini-2024-07-18",
  choices: [
    {
      index: 0,
      message: {
        role: "assistant",
        content: "Hello! How can I assist you today?",
        refusal: null,
        annotations: []
      },
      logprobs: null,
      finish_reason: "stop"
    }
  ],
  usage: {
    prompt_tokens: 82,
    completion_tokens: 10,
    total_tokens: 92,
    prompt_tokens_details: { cached_tokens: 0, audio_tokens: 0 },
    completion_tokens_details: {
      reasoning_tokens: 0,
      audio_tokens: 0,
      accepted_prediction_tokens: 0,
      rejected_prediction_tokens: 0
    }
  },
  service_tier: "default",
  system_fingerprint: "fp_45749412ab"
}
