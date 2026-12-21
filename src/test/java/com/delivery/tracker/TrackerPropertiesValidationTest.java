package com.delivery.tracker;

import com.delivery.tracker.config.TrackerProperties;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
class TrackerPropertiesValidationTest {

    @Autowired
    private TrackerProperties properties;

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    void loadsExpectedDefaultsFromApplicationProperties() {
        assertEquals(35_000, properties.getDatasetSize());
        assertEquals(25, properties.getDefaultPageSize());
        assertEquals(200, properties.getMaxPageSize());
        assertEquals(120, properties.getMaxQueryLength());
        assertEquals("X-Correlation-ID", properties.getCorrelationHeader());
        assertTrue(properties.getPerformance().getQueryBudgetMs() > 0);
        assertTrue(properties.getPerformance().getLookupBudgetMs() > 0);
        assertTrue(properties.getPerformance().getSeedBudgetMs() > 0);
    }

    @Test
    void rejectsDefaultPageSizeLargerThanMaxPageSize() {
        TrackerProperties invalid = new TrackerProperties();
        invalid.setDefaultPageSize(300);
        invalid.setMaxPageSize(100);
        Set<ConstraintViolation<TrackerProperties>> violations = validator.validate(invalid);
        assertFalse(violations.isEmpty());
        assertTrue(violations.stream().anyMatch(v -> v.getMessage().contains("defaultPageSize")));
    }

    @Test
    void rejectsHeaderNameWithWhitespaceOrCrlf() {
        TrackerProperties invalid = new TrackerProperties();
        invalid.setCorrelationHeader("X-Bad Header\r\nInjected");
        Set<ConstraintViolation<TrackerProperties>> violations = validator.validate(invalid);
        assertFalse(violations.isEmpty());
    }

    @Test
    void rejectsDatasetSizeExceedingCapacity() {
        TrackerProperties invalid = new TrackerProperties();
        invalid.setDatasetSize(60_000);
        invalid.setMaxDatasetCapacity(50_000);
        Set<ConstraintViolation<TrackerProperties>> violations = validator.validate(invalid);
        assertFalse(violations.isEmpty());
    }
}
