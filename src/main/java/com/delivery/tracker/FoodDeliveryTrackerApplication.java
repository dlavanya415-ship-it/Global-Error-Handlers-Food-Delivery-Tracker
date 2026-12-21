package com.delivery.tracker;

import com.delivery.tracker.config.TrackerProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

@SpringBootApplication
@EnableConfigurationProperties(TrackerProperties.class)
public class FoodDeliveryTrackerApplication {

    public static void main(String[] args) {
        SpringApplication.run(FoodDeliveryTrackerApplication.class, args);
    }
}
