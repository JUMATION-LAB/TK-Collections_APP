import { type ComponentRef, useState, useRef, useEffect, useId } from 'react';
import { useAuth } from '@/providers/auth-provider';
import * as ImagePicker from 'expo-image-picker';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition'
import { KeyboardVisible } from '../keyBoardVisible'
import ChatMarkdown from '@ronradtke/react-native-markdown-display'
import Markdown from '@ronradtke/react-native-markdown-display'


import {
    View,
    Text,
    ScrollView,
    StyleSheet,
    Image,
    TextInput,
    Pressable,
    Alert,
    KeyboardAvoidingView,
    Platform
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@react-native-vector-icons/ionicons';
import { supabase } from '@/lib/supabase';


export function AiTab({ chat }: { chat: string }) {
    const session = useAuth();
    const userEmail = session.session?.user.email
    const userName = userEmail?.split('@')[0];

    const minInputHeight = 48;
    const maxInputHeight = 120;
    const [inputText, setInputText] = useState('');
    const [inputHeight, setInputHeight] = useState(minInputHeight);
    const [inputCanScroll, setInputCanScroll] = useState(false);
    const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
    const keyboardVisible = KeyboardVisible();
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [aiMessages, setAiMessages] = useState<AIMessage[]>([]);
    const setConversation_idRef = useRef('');
    const conversation_id = setConversation_idRef.current;
    const userIdRef = useRef('');
    const currentTypedMessageRef = useRef('');


    type ChatMessage = {
        id: string,
        sender: 'user' | 'assistant',
        message: string,
        imageUri?: string;
    }
    interface SupabaseMessage {
        conversation_id: string,
        user_id: string,
        role: 'user' | 'assistant' | 'tool',
        content: string
    }

    interface AIMessage {
        role: 'user' | 'assistant' | 'tool',
        content: string
    }

    interface RealtimeMessage {
        id: string;
        role: 'user' | 'assistant' | 'tool';
        content: string;
        conversation_id: string;
        user_id: string;
    };



    const getUserId = async () => {
        const { data, error } = await supabase.auth.getUser();
        if (data) {
            console.log("User data", data.user?.id);
            return (data.user?.id);
        }
        if (error) {
            console.log("Error occured in extracting user data", error);
            return []
        }
    }

    const getMessages = async () => {
        const getId = await getUserId();
        userIdRef.current = (typeof getId == 'string' ? getId : '');
        const userId = userIdRef.current;
        console.log("UserIDD ", getId)
        console.log("current message  ", currentTypedMessageRef.current)

        const { data, error } = await supabase
            .from('ai_messages').select('id, role, content, conversation_id')
            .eq('user_id', userId).order('created_at', { ascending: true });

        if (data) {
            // console.log("All messages in Get:", data);

            // if (data.conversation_id) {


            // setConversation_idRef.current = data?[0].conversation_id;

            setAiMessages((data ?? []).map((msg) => ({
                role: `${(msg.role as 'user' | 'assistant' | 'tool')}`,
                content: `${msg.content}`
            })
            ))

            console.log("All lA messages in Handle: 1", aiMessages)
            console.log("All lA messages in Handle: 1", messages)

            return (data ?? []).map(d => ({
                id: d.id,
                sender: d.role as 'user' | 'assistant',
                message: d.content,
            }));
        }

        if (error) {
            console.log("An error occured", error);
            return []
        };
    }


    /**
     * Supabase channels
     */
  useEffect(() => {
    let isMounted = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const initChat = async () => {
        const id = await getUserId();
        if (!isMounted || typeof id !== 'string' || !id) return;
        userIdRef.current = id;

        const loaded = await getMessages();
        if (!isMounted) return;
        if (loaded) setMessages(loaded);

        // Unique channel name prevents reusing an already-subscribed channel instance
        channel = supabase
            .channel(`ai-messages-${id}-${Date.now()}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'ai_messages',
                    filter: `user_id=eq.${id}`,
                },
                (payload) => {
                    const newMessage = payload.new as RealtimeMessage;
                    const role = newMessage.role;
                    if (role !== 'user' && role !== 'assistant') return;

                    setMessages((prev) => {
                        if (prev.some((msg) => msg.id === newMessage.id)) return prev;
                        return [
                            ...prev,
                            {
                                id: newMessage.id,
                                sender: role,
                                message: newMessage.content,
                            },
                        ];
                    });
                }
            )
            .subscribe((status, err) => {
                if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                    console.error('Channel error', status, err);
                }
            });
    };

    initChat();

    return () => {
        isMounted = false;
        if (channel) {
            supabase.removeChannel(channel);
        }
    };
}, []);



    useEffect(() => {
        const load = async () => {
            const messages = await getMessages();
            if (messages) setMessages((messages));
        }

        load();

    }, [])

    const messageCount = 1;
    const [selectedImageUri, setSelectedImageUri] = useState<string | null>(null);

    const handleImageUpload = async () => {
        try {
            const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (!permission.granted) {
                Alert.alert('Permission required', 'Camera access is needed to choose photos.');
                return;
            }
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                allowsMultipleSelection: true,
                allowsEditing: false,
                quality: 0.8 //This is for upload quality
            })

            if (result.canceled) { Alert.alert("Image upload failed", "Upload Cancelled by user"); return };
            const asset = result["assets"][0];

            if (asset) {
                setSelectedImageUri(asset.uri);
            }
            const imageUri = result["assets"][0]?.uri;
            setSelectedImageUri(imageUri)


        } catch (e) {

        }
    }

   
    const handleSendMessage = async (message: string) => {
        currentTypedMessageRef.current = message;
        const tempUserId = `user-${String(Date.now())}`;
        const tempAiId = `assistant-${String(Date.now())}`;

        setMessages(oldMessages => [
            ...oldMessages,
            {
                id: tempUserId,
                sender: 'user',
                message: currentTypedMessageRef.current,
                ...(selectedImageUri ? { imageUri: selectedImageUri } : {})
            }
        ]);

        setSelectedImageUri(null);
        setInputText('');

        setAiMessages(prev => [
            ...prev,
            {
                role: 'user',
                content: currentTypedMessageRef.current
            }
        ]);

        const { data, error: AIResponseError } = await supabase.functions.invoke('ai-chat', {
            body: {
                prompt: currentTypedMessageRef.current,
                messages: aiMessages,
            }
        });

        if (AIResponseError) console.log("AI response error", AIResponseError.message);

        setMessages(oldMessages => [
            ...oldMessages,
            {
                id: tempAiId,
                sender: 'assistant',
                message: `${data ? data.reply : `We're currently unavailable but trying be back soon!`}`,
            }
        ]);

        if (!setConversation_idRef.current) {
            const { data: conv, error: err } = await supabase
                .from('ai_conversations')
                .insert({
                    title: currentTypedMessageRef.current.trim().slice(0, 30),
                    user_id: userIdRef.current
                })
                .select('id, title')
                .single();

            if (conv) {
                setConversation_idRef.current = conv.id;
            } else {
                console.log("Conversation missing error", err);
            }
        }

        if (data) {
            const { data: savedRows, error: er } = await supabase
                .from('ai_messages')
                .insert([
                    {
                        conversation_id: setConversation_idRef.current,
                        user_id: userIdRef.current,
                        role: 'user',
                        content: currentTypedMessageRef.current
                    },
                    {
                        conversation_id: setConversation_idRef.current,
                        user_id: userIdRef.current,
                        role: 'assistant',
                        content: data.reply
                    }
                ])
                .select('id');

            if (savedRows) {
                setMessages(prev =>
                    prev.map(msg => {
                        if (msg.id === tempUserId && savedRows[0]) return { ...msg, id: savedRows[0].id };
                        if (msg.id === tempAiId && savedRows[1]) return { ...msg, id: savedRows[1].id };
                        return msg;
                    })
                );
            }

            if (er) console.log('Failed to save to Supabase.', er);
        }
    };


    const handleVoiceChat = () => {
        Alert.alert("Choice", 'VoiceChat');
    }

    const handleSpeechToText = async () => {
        Alert.alert("Chat", 'Voice Chatting');
        // const permission = await ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync();
        // if(!permission.granted){
        //     Alert.alert("Permission request." ,"Microphone or speech recognition permission was denied");
        // }
    }


    return (
        <SafeAreaView style={styles.safeArea}>
            <ScrollView style={styles.scrollView}
                ref={scrollRef}
                onContentSizeChange={() => { scrollRef.current?.scrollToEnd({ animated: true }) }}
                contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
                {/* Chattting Cards */}
                {messages.length != 0 ?
                    (
                        <View style={{ width: '100%' }}>
                            {messages.map(msg => (
                                <View key={msg.id}
                                    style={msg.sender == 'user' ? styles.userMsgCard : styles.assistantMsgCard}>
                                    {msg.imageUri ? <Image style={styles.chatImage} source={{ uri: msg.imageUri }} /> : null}
                                    <Text style={msg.sender == 'user' ? { color: '#171717', fontFamily: 'Inter_600SemiBold' } : { color: '#fff', fontFamily: 'Inter_600SemiBold' }}>
                                        {/* <ChatMarkdown  > */}
                                        {msg.message}
                                        {/* </ChatMarkdown> */}
                                    </Text>
                                </View>
                            ))
                            }

                        </View>

                    ) : (
                        <View style={styles.welcomeSection} >
                            <Image source={require('../../../assets/images/Luminous Silk Spiral Assistant Icon.png')} style={{ height: 90, width: 90 }} />
                            <Text style={styles.welcomingText}>
                                Explore what today
                                <Text style={{ textTransform: 'capitalize' }}> {userName}</Text>
                            </Text>
                        </View>
                    )

                }

            </ScrollView>
            <KeyboardAvoidingView
                behavior={Platform.OS == 'ios' ? "padding" : undefined} >
                <View style={[styles.composerSection, { bottom: `${keyboardVisible ? 50 : 90}` }]} >
                    <View style={{ width: '100%' }}>
                        {selectedImageUri ? (
                            <Image
                                source={{ uri: selectedImageUri }}
                                style={styles.imagePreview}
                                resizeMode="cover"
                            />
                        ) : null}
                        <TextInput style={[styles.input, { height: inputHeight }]}
                            multiline
                            value={inputText}
                            onChangeText={setInputText}
                            onContentSizeChange={(event) => {
                                const contentHeight = Math.ceil(event.nativeEvent.contentSize.height);
                                setInputHeight(Math.max(minInputHeight, Math.min(maxInputHeight, contentHeight)));
                                setInputCanScroll(contentHeight > maxInputHeight);
                            }}
                            scrollEnabled={inputCanScroll}
                            textAlignVertical="top"
                            placeholder='Ask TK-Collections Assistant'
                            placeholderTextColor='#2b2828' />
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'flex', justifyContent: 'space-between' }}>
                        <Pressable
                            accessibilityLabel='Upload-Image'
                            accessibilityRole='button'
                            onPress={handleImageUpload}
                        >
                            <Ionicons style={styles.icon} name='camera-outline' size={30} />
                        </Pressable>
                        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'flex-end' }}>

                            <Pressable
                                accessibilityLabel='Text-to-speech'
                                accessibilityRole='button'
                                onPress={handleSpeechToText}

                            >
                                <Ionicons style={styles.icon} name='mic-outline' size={30} />
                            </Pressable>

                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={inputText.trim() ? 'Send message' : 'Start voice input'}
                                onPress={inputText.trim() ? () => handleSendMessage(inputText.trim()) : handleVoiceChat}
                            >
                                <Ionicons style={styles.icon} name={inputText.trim() ? 'send-outline' : 'radio-outline'} size={30} />
                            </Pressable>
                        </View>
                    </View>

                </View>
            </KeyboardAvoidingView>


        </SafeAreaView>
    )

}

const styles = StyleSheet.create({
    userMsgCard: {
        fontSize: 14, color: '#171717',
        maxWidth: 320,
        backgroundColor: 'rgba(189,255,95,0.45)',
        padding: 10,
        paddingRight: 24,
        borderTopLeftRadius: 24,
        alignSelf: 'flex-end',
        marginTop: 8,
        borderBottomRightRadius: 24,
        borderBottomLeftRadius: 24
    },

    assistantMsgCard: {
        fontSize: 14,
        maxWidth: 320,
        backgroundColor: '#131212',
        alignSelf: 'flex-start',
        padding: 10,
        paddingLeft: 24,
        marginRight: 35,
        borderTopRightRadius: 24,
        marginTop: 8,
        borderBottomLeftRadius: 24,
        borderBottomRightRadius: 30
    },
    chatImage: {
        width: 220,
        height: 220,
        borderRadius: 16,
        marginTop: 6,
    },
    imagePreview: {
        width: 100,
        height: 100,
        borderRadius: 16,
        marginTop: 2,
    },
    icon: { color: '#171717', borderRadius: 30, padding: 8, marginLeft: 4 },
    safeArea: { flex: 1, width: '100%' },
    scrollView: { flex: 1, width: '100%', position: 'relative' },
    contentContainer: { flexGrow: 1, alignItems: 'center', width: '100%', paddingHorizontal: 16, paddingBottom: 100 },
    welcomeSection: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', width: '100%', minHeight: 200 },
    composerSection: { position: 'sticky', margin: 'auto', zIndex: 1000, backgroundColor: 'j', width: '98%', padding: 0, paddingTop: 0, borderRadius: 24, borderColor: '#dadada', borderWidth: 1, overflow: 'hidden' },
    navTitle: { color: 'red', fontFamily: 'sans-serif', fontSize: 22 }, placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 70 },
    placeholderIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(189,255,95,0.45)', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
    placeholderTitle: { color: '#171717', fontFamily: 'Inter_700Bold', fontSize: 24, lineHeight: 30 },
    welcomingText: { color: '#171717', fontFamily: 'Inter_700Bold', fontSize: 18, lineHeight: 30 },
    placeholderText: { color: '#686B6F', fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 22, textAlign: 'center', marginTop: 8 },
    input: { color: '#171717', fontFamily: 'Inter_400Regular', backgroundColor: '#dadada', minHeight: 48, maxHeight: 120, fontSize: 18, borderRadius: 22, paddingHorizontal: 12, width: '100%', paddingVertical: 12 },
    composerRow: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        padding: 4,

    }
})



