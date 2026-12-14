import { View } from "react-native"

interface DividerProps {
    orientation?: 'horizontal' | 'vertical'
}

export function Divider({ orientation = 'horizontal' }: DividerProps) {
    return (
        <View className={`rounded-full ${orientation === 'horizontal' ? 'w-full h-[0.5px] border border-border' : 'h-full w-[0.5px] border border-border'}`}/>
    )
}