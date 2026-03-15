import { motion, useSpring, useTransform } from "framer-motion";
import { useEffect } from "react";

export default function AnimatedNumber({ value, format = (v) => v.toFixed(1) }) {
    const springValue = useSpring(value, {
        stiffness: 50,
        damping: 10,
        mass: 1
    });

    useEffect(() => {
        springValue.set(value);
    }, [value, springValue]);

    const displayValue = useTransform(springValue, (current) => format(current));

    return <motion.span>{displayValue}</motion.span>;
}
