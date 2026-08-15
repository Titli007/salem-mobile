import { useAuth } from '@/hooks';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

export default function NotFound() {
    const {isAuthenticated} = useAuth()

    // useEffect(() => {
    //     if(isAuthenticated){
    //     router.replace("/(main)")
    //     }else{
    //         router.replace
    //     }
    // }, [])

    // Return an empty view - this prevents any navigation or UI
    return (
        <View style={{
            flex: 1,
            justifyContent: 'center',
            alignItems: 'center'
        }}>
            <ActivityIndicator color="#fff" size="large" />
        </View>
    )
}
