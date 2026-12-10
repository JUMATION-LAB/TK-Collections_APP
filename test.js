const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY)
async function hey(){

    const { data, error } = await supabase.functions.invoke('quick-handler', {
        body: { name: 'Functions' },
})
    }

    hey()