import { useEffect, useState } from "react";
import { Keyboard } from "react-native";

export function KeyboardVisible(){

    const [keyboardState , setKeyboardState ] = useState(false);

        useEffect(
            ()=>{
                const onShow = Keyboard.addListener('keyboardDidShow',()=>{
                    console.log("Keyboard on")
                    setKeyboardState(true)
                })
                const offShow = Keyboard.addListener('keyboardDidHide',()=>{
                    console.log("Keyboard off")
                    setKeyboardState(false)
                })

                return ()=>{
                    onShow.remove()
                    offShow.remove()
                }
            }
    )

    return keyboardState
}