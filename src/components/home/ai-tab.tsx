import { useState } from 'react';
import { useAuth } from '@/providers/auth-provider';
import {
    View,
    Text,
    StyleSheet
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@react-native-vector-icons/ionicons';


type TipCardProps = {
    title: string;
    description: string;
}


export function AiTab({ chat }: { chat: string }) {

    return (
        <SafeAreaView  >
            <View style={styles.area} >
                <Ionicons name='airplane-outline' size={28} />
                <View style={styles.placeholderIcon}>
                    <Ionicons name="sparkles-outline" size={28} color="#171717" />
                </View>
                <Text style={styles.placeholderTitle}> Explore what today {3}</Text>
            </View>
        </SafeAreaView>
    )

}

const styles = StyleSheet.create({
    area: { justifyContent: 'center', alignItems: 'center', flex:1 },
    navTitle: { color: 'red', fontFamily: 'sans-serif', fontSize: 22 }, placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 70 },
    placeholderIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(189,255,95,0.45)', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
    placeholderTitle: { color: '#171717', fontFamily: 'Inter_700Bold', fontSize: 24, lineHeight: 30 },
    placeholderText: { color: '#686B6F', fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 8 },

})





