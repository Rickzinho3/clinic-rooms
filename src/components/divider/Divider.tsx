import { View } from "react-native"

interface DividerProps {
    orientation?: 'horizontal' | 'vertical'
}

export function Divider({ orientation = 'horizontal' }: DividerProps) {
    return (
        <View className={`rounded-full border-t border-border ${orientation === 'horizontal' ? 'w-full my-2' : 'h-full mx-2'}`}/>
    )
}